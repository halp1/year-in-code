/**
 * One full sync for one user: GitHub profile, emails and installed repos,
 * then clone and log each repo, aggregate and save the deck.
 */
import type { Db } from '../db/driver.ts';
import type { IdentityCandidate, SkippedRepo, SyncProgress } from '../../deck/types.ts';
import type { GhInstallation, GhRepo, GhUser } from '../github/api.ts';
import { config as loadConfig, type Config } from '../config.ts';
import { nowMs } from '../clock.ts';
import { githubClientFor } from '../github/index.ts';
import { extraIdentities, getUser, saveDeck } from '../users.ts';
import { aggregate, type RepoHistory } from './aggregate.ts';
import { diskBudgetFor, type DiskBudget } from './disk.ts';
import { fetchHistory as gitFetchHistory, GitFailure, type FetchHistory } from './git.ts';
import { findCandidates, identityMatcher, type Identity } from './identity.ts';

/** The API repo JSON as the collector reads it. `created_at` is present on every GitHub repo. */
export interface CollectRepo extends GhRepo {
	created_at?: string | null;
}

export interface GithubSource {
	accessToken(): Promise<string>;
	user(): Promise<GhUser>;
	verifiedEmails(): Promise<string[]>;
	installations(): Promise<GhInstallation[]>;
	installationRepos(installationId: number): Promise<CollectRepo[]>;
}

export interface SyncOptions {
	onProgress?: (p: SyncProgress) => void;
	signal?: AbortSignal;
	github?: GithubSource;
	fetchHistory?: FetchHistory;
	disk?: DiskBudget;
	config?: Config;
	now?: () => number;
}

export type SyncResult =
	| { status: 'synced'; commits: number; repos: number; skipped: number }
	| { status: 'no_installation' };

interface Planned {
	repo: CollectRepo;
	label: string;
}

/** Keeps repos pushed this year, newest first, capped. Extras and oversized repos become skipped entries. */
export function planRepos(all: CollectRepo[], year: number, maxRepos: number, maxRepoKb: number): { planned: Planned[]; skipped: SkippedRepo[] } {
	const byId = new Map<number, CollectRepo>();
	for (const r of all) byId.set(r.id, r);
	const since = `${year}-01-01`;
	const recent = [...byId.values()]
		.filter((r) => r.pushed_at !== null && r.pushed_at >= since)
		.sort((a, b) => (b.pushed_at! < a.pushed_at! ? -1 : b.pushed_at! > a.pushed_at! ? 1 : 0));
	const names = new Map<string, number>();
	for (const r of recent) names.set(r.name.toLowerCase(), (names.get(r.name.toLowerCase()) ?? 0) + 1);
	const label = (r: CollectRepo) => (names.get(r.name.toLowerCase())! > 1 ? r.full_name : r.name);

	const planned: Planned[] = [];
	const skipped: SkippedRepo[] = [];
	for (const [i, repo] of recent.entries()) {
		if (i >= maxRepos) skipped.push({ repo: label(repo), private: repo.private, reason: 'over the repo limit' });
		else if (repo.size > maxRepoKb) skipped.push({ repo: label(repo), private: repo.private, reason: 'too large' });
		else planned.push({ repo, label: label(repo) });
	}
	return { planned, skipped };
}

export async function syncUser(db: Db, userId: number, opts: SyncOptions = {}): Promise<SyncResult> {
	const cfg = opts.config ?? loadConfig();
	const now = opts.now ?? nowMs;
	const gh: GithubSource = opts.github ?? githubClientFor(db, userId);
	const fetchHistory = opts.fetchHistory ?? gitFetchHistory;
	const disk = opts.disk ?? diskBudgetFor(cfg.workDir);
	const year = cfg.deckYear;
	const throughAt = new Date(now()).toISOString();

	const profile = await gh.user();
	db.prepare('UPDATE users SET login = ?, name = ?, avatar_url = ? WHERE id = ?').run(profile.login, profile.name, profile.avatar_url, userId);
	const emails = await gh.verifiedEmails();
	db.prepare('UPDATE users SET verified_emails = ? WHERE id = ?').run(JSON.stringify(emails), userId);

	const installations = await gh.installations();
	db.prepare('UPDATE users SET installation_id = ? WHERE id = ?').run(installations[0]?.id ?? null, userId);
	if (!installations.length) return { status: 'no_installation' };

	const all: CollectRepo[] = [];
	for (const inst of installations) all.push(...(await gh.installationRepos(inst.id)));
	const { planned, skipped } = planRepos(all, year, cfg.maxRepos, cfg.maxRepoKb);

	const user = getUser(db, userId);
	if (!user) throw new Error(`user ${userId} no longer exists`);
	const identity: Identity = {
		id: userId,
		login: profile.login,
		name: profile.name,
		verifiedEmails: emails,
		extraIdentities: extraIdentities(user)
	};

	const progress: SyncProgress = { repos_total: planned.length, repos_done: 0, current: null };
	const active = new Set<string>();
	const report = () => opts.onProgress?.({ ...progress, current: [...active].at(-1) ?? null });
	// Slots stay in planned order so dedupe, which keeps the first repo to claim a SHA, is deterministic.
	const results: (RepoHistory | SkippedRepo | undefined)[] = new Array(planned.length);
	let next = 0;
	let failed = false;
	const fetchOne = async ({ repo, label }: Planned): Promise<RepoHistory | SkippedRepo> => {
		const createdThisYear = (repo.created_at ?? '').startsWith(`${year}-`);
		const release = await disk.acquire(repo.size * 1024, opts.signal);
		if (!release) return { repo: label, private: repo.private, reason: 'not enough disk space' };
		try {
			const log = await fetchHistory({
				url: `${cfg.github.gitBase}/${repo.full_name}.git`,
				token: cfg.github.allowFileProtocol ? null : await gh.accessToken(),
				year,
				workDir: cfg.workDir,
				allowFileProtocol: cfg.github.allowFileProtocol,
				wantOldest: createdThisYear && !repo.fork,
				signal: opts.signal
			});
			return { repo: label, private: repo.private, fork: repo.fork, createdThisYear, oldest: log.oldest, commits: log.commits };
		} catch (err) {
			if (!(err instanceof GitFailure)) throw err;
			return { repo: label, private: repo.private, reason: err.reason };
		} finally {
			release();
		}
	};
	const lane = async () => {
		while (next < planned.length && !failed) {
			opts.signal?.throwIfAborted();
			const i = next++;
			const { label } = planned[i];
			active.add(label);
			report();
			try {
				results[i] = await fetchOne(planned[i]);
			} catch (err) {
				failed = true;
				throw err;
			} finally {
				active.delete(label);
			}
			progress.repos_done++;
			report();
		}
	};
	await Promise.all(Array.from({ length: Math.min(cfg.cloneConcurrency, planned.length) }, lane));

	const histories: RepoHistory[] = [];
	for (const r of results) {
		if (!r) continue;
		if ('reason' in r) skipped.push(r);
		else histories.push(r);
	}
	opts.onProgress?.({ ...progress, current: null });

	const isUser = identityMatcher(identity);
	const deck = aggregate({ year, generated: new Date(now()).toISOString(), throughAt, repos: histories, isUser, skipped });
	const candidates: IdentityCandidate[] = findCandidates(uniqueYearCommits(histories, year), identity);

	db.transaction(() => {
		saveDeck(db, userId, deck, Math.floor(now() / 1000));
		db.prepare('UPDATE users SET identity_candidates = ? WHERE id = ?').run(JSON.stringify(candidates), userId);
	});
	return { status: 'synced', commits: deck.totals.commits, repos: deck.totals.repos, skipped: skipped.length };
}

function* uniqueYearCommits(histories: RepoHistory[], year: number) {
	const seen = new Set<string>();
	for (const h of histories) {
		for (const c of h.commits) {
			if (seen.has(c.sha) || !c.iso.startsWith(`${year}-`)) continue;
			seen.add(c.sha);
			yield c;
		}
	}
}
