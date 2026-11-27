import { expect, test } from 'vitest';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import { GitFailure, type FetchHistory } from '../src/lib/server/collect/git.ts';
import { syncUser, type CollectRepo, type GithubSource } from '../src/lib/server/collect/run.ts';
import { getDeck } from '../src/lib/server/users.ts';
import { addUser, testConfig } from './helpers.ts';

const repo = (id: number, name: string): CollectRepo => ({
	id, name, full_name: `me/${name}`, private: false, fork: false, size: 1,
	pushed_at: `2026-06-${String(30 - id).padStart(2, '0')}T00:00:00Z`, default_branch: 'main', created_at: '2020-01-01T00:00:00Z'
});
const REPOS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n, i) => repo(i + 1, n));
const SHARED = 'f'.repeat(40);

const github: GithubSource = {
	accessToken: async () => 't',
	user: async () => ({ id: 1, login: 'me', name: null, avatar_url: null }),
	verifiedEmails: async () => ['me@x.dev'],
	installations: async () => [{ id: 9, account: { id: 1, login: 'me' } }],
	installationRepos: async () => REPOS
};

const commit = (sha: string, subject: string) => ({
	sha, name: 'Me', email: 'me@x.dev', iso: '2026-05-01T10:00:00+00:00', parents: ['p'], subject, coauthors: [],
	files: [{ path: 'x.ts', add: 1, rem: 0, binary: false }]
});

test('repos clone in parallel up to the cap, results keep planned order, and a fatal error stops new clones', async () => {
	const db = createMemoryDb();
	addUser(db, 1, 'me');
	let running = 0;
	let peak = 0;
	const started: string[] = [];
	// Later repos finish first, and every repo carries the same SHA, so dedupe credits whichever result comes first.
	const fetchHistory: FetchHistory = async ({ url }) => {
		const name = url.split('/').at(-1)!.replace('.git', '');
		started.push(name);
		running++;
		peak = Math.max(peak, running);
		await new Promise((r) => setTimeout(r, (8 - REPOS.findIndex((x) => x.name === name)) * 5));
		running--;
		if (name === 'c') throw new GitFailure('clone failed', 'boom');
		return { commits: [commit(SHARED, `from ${name}`)], oldest: null };
	};
	const progress: number[] = [];
	await syncUser(db, 1, { github, fetchHistory, config: testConfig({ CLONE_CONCURRENCY: '3' }), now: () => 0, onProgress: (p) => progress.push(p.repos_done) });

	expect(peak).toBe(3);
	expect(started).toHaveLength(7);
	expect(progress.at(-1)).toBe(7);
	const deck = getDeck(db, 1)!.data;
	expect(deck.first_commit?.subject).toBe('from a');
	expect(deck.excluded.duplicate_commits).toBe(5);
	expect(deck.skipped).toEqual([{ repo: 'c', private: false, reason: 'clone failed' }]);

	started.length = 0;
	const fatal: FetchHistory = async ({ url }) => {
		started.push(url);
		await new Promise((r) => setTimeout(r, 5));
		throw new Error('token revoked');
	};
	await expect(syncUser(db, 1, { github, fetchHistory: fatal, config: testConfig({ CLONE_CONCURRENCY: '2' }), now: () => 0 })).rejects.toThrow('token revoked');
	expect(started.length).toBeLessThanOrEqual(2);
});
