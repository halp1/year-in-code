import { expect, test } from 'vitest';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import { DiskBudget } from '../src/lib/server/collect/disk.ts';
import type { FetchHistory } from '../src/lib/server/collect/git.ts';
import { syncUser, type CollectRepo, type GithubSource } from '../src/lib/server/collect/run.ts';
import { getDeck } from '../src/lib/server/users.ts';
import { addUser, testConfig } from './helpers.ts';

const KB = 1024;

test('parallel clones share free disk: big repos wait their turn and one that can never fit is skipped', async () => {
	// 100 KB free on disk, 10 KB kept back, so 90 KB for clones.
	const disk = new DiskBudget(async () => 100 * KB, 10 * KB);
	const sizes: Record<string, number> = { a: 60, b: 60, c: 20, huge: 95 };
	const repos: CollectRepo[] = Object.entries(sizes).map(([name, size], i) => ({
		id: i + 1, name, full_name: `me/${name}`, private: false, fork: false, size,
		pushed_at: `2026-06-${String(20 - i).padStart(2, '0')}T00:00:00Z`, default_branch: 'main', created_at: '2020-01-01T00:00:00Z'
	}));
	const github: GithubSource = {
		accessToken: async () => 't',
		user: async () => ({ id: 1, login: 'me', name: null, avatar_url: null }),
		verifiedEmails: async () => ['me@x.dev'],
		installations: async () => [{ id: 9, account: { id: 1, login: 'me' } }],
		installationRepos: async () => repos
	};
	const live = new Set<string>();
	let peakKb = 0;
	const fetchHistory: FetchHistory = async ({ url }) => {
		const name = url.split('/').at(-1)!.replace('.git', '');
		live.add(name);
		peakKb = Math.max(peakKb, [...live].reduce((n, r) => n + sizes[r], 0));
		await new Promise((r) => setTimeout(r, 5));
		live.delete(name);
		return { commits: [], oldest: null };
	};

	const db = createMemoryDb();
	addUser(db, 1, 'me');
	await syncUser(db, 1, { github, fetchHistory, disk, config: testConfig({ CLONE_CONCURRENCY: '4' }), now: () => 0 });

	expect(peakKb).toBeLessThanOrEqual(90);
	expect(getDeck(db, 1)!.data.skipped).toEqual([{ repo: 'huge', private: false, reason: 'not enough disk space' }]);
	expect(await disk.acquire(90 * KB)).not.toBeNull();
});
