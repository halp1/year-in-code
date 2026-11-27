import { expect, test } from 'vitest';
import type { JobRow } from '../src/lib/server/jobs/queue.ts';
import { syncState } from '../src/lib/server/status.ts';
import type { UserRow } from '../src/lib/server/users.ts';

const user = (o: Partial<UserRow> = {}) => ({ needs_reauth: 0, installation_id: 77, ...o }) as UserRow;
const job = (status: JobRow['status'], o: Partial<JobRow> = {}) => ({ status, progress: null, error: 'clone of private/repo failed', ...o }) as JobRow;
const deck = { commits: 412, through_at: 1_796_000_000 };

test.each([
	['reauth wins over everything', user({ needs_reauth: 1 }), job('running'), deck, { state: 'needs_reauth' }],
	[
		'running with progress',
		user(),
		job('running', { progress: '{"repos_total":3,"repos_done":1,"current":"a/b"}' }),
		null,
		{ state: 'syncing', repos_total: 3, repos_done: 1, current: 'a/b' }
	],
	['running with junk progress', user(), job('running', { progress: '{' }), null, { state: 'syncing', repos_total: 0, repos_done: 0, current: null }],
	['queued', user(), job('queued'), deck, { state: 'queued' }],
	['no installation and no deck', user({ installation_id: null }), undefined, null, { state: 'no_installation' }],
	['failed hides the error text', user(), job('failed'), null, { state: 'failed', error: 'sync_failed' }],
	['empty deck', user(), job('done'), { commits: 0, through_at: 1 }, { state: 'empty' }],
	['ready carries only the sync time', user(), job('done'), deck, { state: 'ready', through_at: '2026-11-30T00:53:20.000Z' }],
	['uninstalled keeps the deck', user({ installation_id: null }), job('done'), deck, { state: 'ready', through_at: '2026-11-30T00:53:20.000Z' }]
])('%s', (_label, u, j, d, want) => {
	expect(syncState(u, j, d)).toEqual(want);
});
