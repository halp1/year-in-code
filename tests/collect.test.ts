import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { DeckData } from '../src/lib/deck/types.ts';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import { fetchHistory, GitFailure, removeInside, wipeWorkDir } from '../src/lib/server/collect/git.ts';
import { syncUser, type CollectRepo, type GithubSource } from '../src/lib/server/collect/run.ts';
import { getDeck, getUser, identityCandidates } from '../src/lib/server/users.ts';
import { addUser, testConfig } from './helpers.ts';

type Who = [name: string, email: string];
const ME: Who = ['halp', 'me@example.com'];
const ME_NOREPLY: Who = ['Josh Liu', '4242+halp@users.noreply.github.com'];
const STRANGER: Who = ['Stranger', 'stranger@x.dev'];
const LAPTOP: Who = ['halp', 'old@laptop.local'];

let root: string;
let gitBase: string;
let workDir: string;

function git(cwd: string, args: string[], env: Record<string, string> = {}): string {
	return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
		cwd,
		encoding: 'utf8',
		env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...env }
	});
}

function repo(name: string): string {
	const dir = join(gitBase, 'halp', `${name}.git`);
	mkdirSync(dir, { recursive: true });
	git(dir, ['init', '-q', '-b', 'main']);
	return dir;
}

function dated(who: Who, iso: string, committerIso = iso): Record<string, string> {
	return {
		GIT_AUTHOR_NAME: who[0],
		GIT_AUTHOR_EMAIL: who[1],
		GIT_AUTHOR_DATE: iso,
		GIT_COMMITTER_NAME: who[0],
		GIT_COMMITTER_EMAIL: who[1],
		GIT_COMMITTER_DATE: committerIso
	};
}

const lines = (n: number, tag = 'line') => Array.from({ length: n }, (_, i) => `${tag} ${i}\n`).join('');

function commit(dir: string, who: Who, iso: string, subject: string, files: Record<string, string> = {}, trailer = ''): void {
	for (const [path, body] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), body);
	}
	git(dir, ['add', '-A']);
	git(dir, ['commit', '-q', '--allow-empty', '-m', trailer ? `${subject}\n\n${trailer}` : subject], dated(who, iso));
}

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'collect-'));
	gitBase = join(root, 'remote');
	workDir = join(root, 'work');

	const app = repo('app');
	commit(app, ME, '2025-06-01T10:00:00+00:00', 'init', { 'README.md': 'hi\n', 'src/a.ts': lines(10) });
	git(app, ['branch', 'legacy']);
	// Wall clock says 2025 although UTC says 2026: not counted.
	commit(app, ME, '2025-12-31T23:00:00-05:00', 'nye', { 'README.md': 'hi\nthere\n' });
	commit(app, ME, '2026-01-05T09:00:00-08:00', 'feat: add parser', { 'src/a.ts': lines(15) });
	// 23:30 in Los Angeles is already Jan 6 in UTC.
	commit(app, ME_NOREPLY, '2026-01-05T23:30:00-08:00', 'idk maybe this works', { 'src/b.py': lines(3) }, 'Co-authored-by: Bot <bot@x.dev>');
	// 02:15 in Tokyo is still Jan 5 in UTC.
	commit(app, ME, '2026-01-06T02:15:00+09:00', 'oops fix typo i think', { 'src/b.py': lines(2) + 'fixed\n' });
	commit(app, STRANGER, '2026-01-07T12:00:00+00:00', 'stranger thing', { 'other.txt': lines(4) });
	git(app, ['mv', 'src/a.ts', 'src/a2.ts']);
	mkdirSync(join(app, 'src/lib'));
	git(app, ['mv', 'src/a2.ts', 'src/lib/a.ts']);
	commit(app, ME, '2026-01-07T14:00:00+00:00', 'refactor: move a', { 'src/lib/a.ts': lines(15) + 'moved\n' });
	commit(app, ME, '2026-01-08T10:00:00+00:00', 'chore: deps', { 'bun.lock': lines(20), 'package.json': '{\n"a": 1\n}\n' });
	commit(app, ME, '2026-01-08T11:00:00+00:00', 'feat: risky', { 'risky.ts': lines(2) });
	git(app, ['checkout', '-q', '-b', 'side', 'HEAD~2']);
	// A cherry-pick keeps author time and subject under a new SHA.
	git(app, ['cherry-pick', 'main'], { GIT_COMMITTER_NAME: ME[0], GIT_COMMITTER_EMAIL: ME[1], GIT_COMMITTER_DATE: '2026-01-09T00:00:00+00:00' });
	git(app, ['checkout', '-q', 'main']);
	git(app, ['revert', '--no-edit', 'HEAD'], dated(ME, '2026-01-10T03:00:00-05:00'));
	for (let d = 1; d <= 5; d++) commit(app, LAPTOP, `2026-02-0${d}T10:00:00+00:00`, `wip ${d}`, { 'n.txt': lines(d) });
	commit(app, ME, '2026-02-10T10:00:00+00:00', 'docs: readme', { 'README.md': lines(3) });
	commit(app, ME, '2026-02-10T11:00:00+00:00', 'fix: thing', { 'src/b.py': lines(4) });
	git(app, ['checkout', '-q', 'legacy']);
	commit(app, STRANGER, '2025-09-01T10:00:00+00:00', 'old branch work', { 'legacy.txt': lines(2) });
	git(app, ['checkout', '-q', 'main']);
	// Merging a branch from before the cutoff makes the shallow clone hide main's history unless repaired.
	git(app, ['merge', '-q', '--no-ff', 'legacy', '-m', "Merge branch 'legacy'"], dated(ME, '2026-02-11T10:00:00+00:00'));
	git(app, ['branch', '-D', '-q', 'legacy']);

	const fork = join(gitBase, 'halp', 'app-fork.git');
	execFileSync('git', ['clone', '-q', app, fork], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } });
	commit(fork, ME, '2026-03-03T20:00:00+00:00', 'feat: fork only', { 'web/dist/bundle.js': lines(50), 'web/app.ts': lines(5) });

	const fresh = repo('fresh');
	commit(fresh, ME, '2026-04-01T09:00:00+02:00', 'first', { 'main.rs': lines(6) });
	commit(fresh, ME, '2026-04-02T09:00:00+02:00', 'second', { 'main.rs': lines(8) });

	const quiet = repo('quiet');
	commit(quiet, ME, '2025-03-01T10:00:00+00:00', 'long ago', { 'x.go': lines(2) });
	repo('empty');
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

function ghRepo(id: number, name: string, extra: Partial<CollectRepo> = {}): CollectRepo {
	return {
		id,
		name,
		full_name: `halp/${name}`,
		private: false,
		fork: false,
		size: 10,
		pushed_at: '2026-06-01T00:00:00Z',
		default_branch: 'main',
		created_at: '2024-01-01T00:00:00Z',
		...extra
	};
}

const REPOS: CollectRepo[] = [
	ghRepo(1, 'app', { private: true, pushed_at: '2026-02-11T10:00:00Z', created_at: '2026-01-01T00:00:00Z' }),
	ghRepo(2, 'app-fork', { fork: true, pushed_at: '2026-03-03T20:00:00Z' }),
	ghRepo(3, 'fresh', { created_at: '2026-04-01T00:00:00Z' }),
	ghRepo(4, 'quiet'),
	ghRepo(5, 'empty'),
	ghRepo(6, 'huge', { size: 9_999_999 }),
	ghRepo(7, 'stale', { pushed_at: '2025-11-01T00:00:00Z' })
];

const github: GithubSource = {
	accessToken: async () => 'unused',
	user: async () => ({ id: 4242, login: 'halp', name: 'Josh Liu', avatar_url: 'https://a/x.png' }),
	verifiedEmails: async () => ['me@example.com'],
	installations: async () => [{ id: 77, account: null }, { id: 78, account: null }],
	installationRepos: async (id) => (id === 77 ? REPOS : [REPOS[0]])
};

test('collector: clone in file mode through aggregate', async () => {
	const db = createMemoryDb();
	addUser(db, 4242, 'halp');
	const config = testConfig({ GITHUB_GIT_BASE: gitBase, WORK_DIR: workDir, DECK_YEAR: '2026', MAX_REPO_KB: '1000' });
	const progress: (string | null)[] = [];
	const result = await syncUser(db, 4242, {
		github,
		config,
		now: () => Date.parse('2026-11-26T12:00:00Z'),
		onProgress: (p) => progress.push(p.current)
	});
	expect(result).toEqual({ status: 'synced', commits: 13, repos: 3, skipped: 1 });
	expect(new Set(progress)).toEqual(new Set(['fresh', 'quiet', 'empty', 'app-fork', 'app', null]));
	expect(progress.at(-1)).toBeNull();
	expect(readdirSync(workDir)).toEqual([]);

	const d: DeckData = getDeck(db, 4242)!.data;
	expect(d.totals).toMatchObject({ commits: 13, repos: 3, active_days: 10, merges: 1, late_night: 2, coauthored: 1, repos_born: ['fresh'] });
	expect(d.identities).toEqual(['Josh Liu <4242+halp@users.noreply.github.com>', 'halp <me@example.com>']);
	// 1 cherry-pick plus the 10 of the user's 2026 commits the fork shares by SHA.
	expect(d.excluded).toEqual({ duplicate_commits: 11, other_author_commits: { app: 6 } });
	expect(d.skipped).toEqual([{ repo: 'huge', private: false, reason: 'too large' }]);

	expect(d.per_day).toEqual({
		'2026-01-05': 2, '2026-01-06': 1, '2026-01-07': 1, '2026-01-08': 2, '2026-01-10': 1,
		'2026-02-10': 2, '2026-02-11': 1, '2026-03-03': 1, '2026-04-01': 1, '2026-04-02': 1
	});
	expect(d.per_month.slice(0, 5)).toEqual([7, 3, 1, 2, 0]);
	const hourOf = Object.fromEntries(d.hours.map((n, h) => [h, n]).filter(([, n]) => n));
	expect(hourOf).toEqual({ 2: 1, 3: 1, 9: 3, 10: 3, 11: 2, 14: 1, 20: 1, 23: 1 });
	expect(d.weekdays).toEqual([2, 4, 3, 3, 0, 1, 0]);
	expect(d.streak).toEqual({ days: 4, start: '2026-01-05', end: '2026-01-08' });
	expect(d.busiest_day).toMatchObject({ date: '2026-02-10', commits: 2, tied_with: ['2026-01-05', '2026-01-08'], first: '10:00', last: '11:00' });
	expect(d.late_night).toMatchObject({ count: 2, by_hour: [0, 0, 1, 1, 0], latest: { subject: 'Revert "feat: risky"', time: '03:00', private: true } });

	expect(d.fun.reverts).toEqual([
		{
			repo: 'app', private: true, date: '2026-01-10', time: '03:00', subject: 'Revert "feat: risky"', reverted: 'feat: risky',
			original: { repo: 'app', private: true, date: '2026-01-08', time: '11:00', subject: 'feat: risky' }
		}
	]);
	expect(d.fun.most_reverted).toEqual(['feat: risky', 1]);
	expect(d.fun.funniest).toMatchObject({ subject: 'oops fix typo i think', hits: 2 });
	expect(d.fun.no_clue_count).toBe(1);
	expect(d.first_commit).toMatchObject({ subject: 'feat: add parser', date: '2026-01-05', time: '09:00' });
	expect(d.last_commit).toMatchObject({ repo: 'fresh', subject: 'second' });

	const byRepo = Object.fromEntries(d.repos.map((r) => [r.repo, r]));
	expect(d.repos.map((r) => r.repo)).toEqual(['app', 'fresh', 'app-fork']);
	expect(byRepo.app).toMatchObject({ commits: 10, private: true, first: '2026-01-05', last: '2026-02-11', top_lang: 'TypeScript' });
	expect(byRepo.fresh.top_lang).toBe('Rust');
	// Diffs at the shallow boundary are real diffs, not whole trees.
	expect(d.fun.biggest_commit).toMatchObject({ repo: 'app-fork', subject: 'feat: fork only', lines: 55, files: 2 });

	const langs = Object.fromEntries(d.languages.map((l) => [l.lang, [l.touches, l.lines]]));
	expect(langs).toEqual({ TypeScript: [5, 15], Python: [3, 8], Lockfile: [1, 20], JSON: [1, 3], Markdown: [1, 5], Rust: [2, 8] });
	expect([d.totals.code_add, d.totals.code_rem]).toEqual([27, 4]);
	expect(d.top_files.find((f) => f.path === 'src/lib/a.ts')).toEqual({ repo: 'app', private: true, path: 'src/lib/a.ts', commits: 1, churn: 1 });
	expect(d.top_files.some((f) => f.path === 'bun.lock')).toBe(false);
	expect(d.types).toMatchObject({ feat: 3, freeform: 4, merge: 1, revert: 1, fix: 1, docs: 1, refactor: 1, chore: 1 });

	const user = getUser(db, 4242)!;
	expect([user.name, user.installation_id, user.verified_emails]).toEqual(['Josh Liu', 77, '["me@example.com"]']);
	expect(identityCandidates(user)).toEqual([{ email: 'old@laptop.local', name: 'halp', commits: 5 }]);
});

test('no installation keeps the existing deck', async () => {
	const db = createMemoryDb();
	addUser(db, 4242, 'halp');
	db.prepare('UPDATE users SET installation_id = 5 WHERE id = 4242').run();
	const config = testConfig({ GITHUB_GIT_BASE: gitBase, WORK_DIR: workDir });
	const result = await syncUser(db, 4242, { github: { ...github, installations: async () => [] }, config, now: () => 0 });
	expect(result).toEqual({ status: 'no_installation' });
	expect(getUser(db, 4242)!.installation_id).toBeNull();
	expect(getDeck(db, 4242)).toBeNull();
});

test('clone timeouts and refused paths are contained', async () => {
	const opts = { url: join(gitBase, 'halp', 'app.git'), token: null, year: 2026, workDir, allowFileProtocol: true, wantOldest: false };
	await expect(fetchHistory({ ...opts, cloneTimeoutMs: 1 })).rejects.toSatisfy((e) => e instanceof GitFailure && e.reason === 'clone timed out');
	await expect(fetchHistory({ ...opts, allowFileProtocol: false })).rejects.toSatisfy((e) => e instanceof GitFailure && e.reason === 'clone failed');
	expect(readdirSync(workDir)).toEqual([]);

	await expect(removeInside(workDir, workDir)).rejects.toThrow(/refusing/);
	await expect(removeInside(workDir, join(workDir, '..', 'remote'))).rejects.toThrow(/refusing/);
	await expect(removeInside(workDir, `${workDir}-evil/x`)).rejects.toThrow(/refusing/);
	mkdirSync(join(workDir, 'leftover', 'deep'), { recursive: true });
	await wipeWorkDir(workDir);
	expect(readdirSync(workDir)).toEqual([]);
	expect(readdirSync(gitBase)).toEqual(['halp']);
});
