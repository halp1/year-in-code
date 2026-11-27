import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createMemoryDb, openMigratedFile } from '../src/lib/server/db/index.ts';
import { claim, complete, enqueue, fail, heartbeat, releaseOrphans, requeueStale, STALE_AFTER } from '../src/lib/server/jobs/queue.ts';
import { addUser } from './helpers.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

test('two processes claiming from one file never get the same job', () => {
	const dir = mkdtempSync(join(tmpdir(), 'queue-'));
	dirs.push(dir);
	const a = openMigratedFile(join(dir, 'q.db'));
	const b = openMigratedFile(join(dir, 'q.db'));
	for (let id = 1; id <= 20; id++) {
		addUser(a, id);
		enqueue(a, id, id % 2 ? 'sweep' : 'initial', 100);
	}
	const seen: number[] = [];
	for (;;) {
		const ja = claim(a, 100);
		const jb = claim(b, 100);
		if (!ja && !jb) break;
		for (const j of [ja, jb]) if (j) seen.push(j.id);
	}
	expect(seen).toHaveLength(20);
	expect(new Set(seen).size).toBe(20);
	a.close();
	b.close();
});

test('priority order, one active job per user, and reruns requested mid-sync', () => {
	const db = createMemoryDb();
	addUser(db, 1);
	addUser(db, 2);
	enqueue(db, 1, 'sweep', 100);
	enqueue(db, 2, 'refresh', 100);
	enqueue(db, 1, 'initial', 100); // upgrades user 1's queued sweep
	expect(db.prepare('SELECT COUNT(*) AS n FROM sync_jobs').get()).toEqual({ n: 2 });

	const first = claim(db, 100)!;
	expect([first.user_id, first.kind]).toEqual([1, 'initial']);
	enqueue(db, 1, 'webhook', 101); // while running: no second active row
	expect(db.prepare(`SELECT COUNT(*) AS n FROM sync_jobs WHERE user_id = 1`).get()).toEqual({ n: 1 });
	complete(db, first, 102);
	const follow = claim(db, 102)!;
	expect([follow.user_id, follow.kind]).toEqual([1, 'webhook']);
	expect(claim(db, 102)?.user_id).toBe(2);
});

test('stale jobs are requeued with backoff and fail for good after three attempts', () => {
	const db = createMemoryDb();
	addUser(db, 1);
	enqueue(db, 1, 'initial', 0);
	let now = 0;
	for (let attempt = 1; attempt <= 3; attempt++) {
		const job = claim(db, now)!;
		expect(job.attempts).toBe(attempt);
		heartbeat(db, job.id, now, { repos_total: 3, repos_done: 1, current: 'x' });
		expect(requeueStale(db, now + STALE_AFTER - 1)).toBe(0);
		now += STALE_AFTER + 1;
		expect(requeueStale(db, now)).toBe(1);
		expect(claim(db, now)).toBeNull(); // backoff holds it back
		now += 31 * 60;
	}
	const row = db.prepare<{ status: string; error: string }>('SELECT status, error FROM sync_jobs').get()!;
	expect(row.status).toBe('failed');

	enqueue(db, 1, 'refresh', now);
	const retry = claim(db, now)!;
	fail(db, retry, 'needs reauth', now, true);
	expect(db.prepare(`SELECT COUNT(*) AS n FROM sync_jobs WHERE status = 'failed'`).get()).toEqual({ n: 2 });
});

test('a redeployed worker resumes jobs the old one left running, without spending an attempt', () => {
	const db = createMemoryDb();
	addUser(db, 1);
	addUser(db, 2);
	enqueue(db, 1, 'initial', 100);
	enqueue(db, 2, 'refresh', 100);
	const job = claim(db, 100)!;
	heartbeat(db, job.id, 130, { repos_total: 70, repos_done: 30, current: 'clipfarm' });

	expect(releaseOrphans(db, 140)).toBe(1);
	const again = claim(db, 140)!;
	expect([again.id, again.attempts, again.progress]).toEqual([job.id, 1, null]);
	expect(db.prepare(`SELECT status FROM sync_jobs WHERE user_id = 2`).get()).toEqual({ status: 'queued' });
});
