/**
 * The sync job queue. One queued or running job per user, enforced by a
 * partial unique index. Times are unix seconds.
 */
import type { Db } from '../db/driver.ts';
import type { SyncProgress } from '../../deck/types.ts';

export type JobKind = 'initial' | 'refresh' | 'sweep' | 'webhook';
export const PRIORITY: Record<JobKind, number> = { initial: 0, webhook: 0, refresh: 1, sweep: 2 };
export const MAX_ATTEMPTS = 3;
/** Heartbeats come every 30 s, so two minutes of silence means the worker is gone. */
export const STALE_AFTER = 2 * 60;
const BACKOFF = [60, 5 * 60, 30 * 60];

export interface JobRow {
	id: number;
	user_id: number;
	kind: JobKind;
	priority: number;
	status: 'queued' | 'running' | 'done' | 'failed';
	attempts: number;
	run_after: number;
	heartbeat_at: number | null;
	progress: string | null;
	rerun: number;
	error: string | null;
	created_at: number;
	finished_at: number | null;
}

/**
 * Enqueue a sync. If the user already has a queued job it is upgraded to the
 * better priority. If one is running, it is flagged to run again on finish so a
 * repo selection change mid-sync is never lost.
 */
export function enqueue(db: Db, userId: number, kind: JobKind, now: number): void {
	db.transaction(() => {
		const active = db
			.prepare<JobRow>(`SELECT * FROM sync_jobs WHERE user_id = ? AND status IN ('queued', 'running')`)
			.get(userId);
		if (!active) {
			db.prepare(
				`INSERT INTO sync_jobs (user_id, kind, priority, run_after, created_at) VALUES (?, ?, ?, ?, ?)`
			).run(userId, kind, PRIORITY[kind], now, now);
		} else if (active.status === 'queued') {
			if (PRIORITY[kind] < active.priority) {
				db.prepare('UPDATE sync_jobs SET kind = ?, priority = ?, run_after = MIN(run_after, ?) WHERE id = ?').run(
					kind,
					PRIORITY[kind],
					now,
					active.id
				);
			}
		} else if (kind !== 'sweep') {
			db.prepare('UPDATE sync_jobs SET rerun = 1 WHERE id = ?').run(active.id);
		}
	});
}

export function claim(db: Db, now: number): JobRow | null {
	const row = db
		.prepare<JobRow>(
			`UPDATE sync_jobs SET status = 'running', attempts = attempts + 1, heartbeat_at = ?, progress = NULL
			 WHERE id = (SELECT id FROM sync_jobs WHERE status = 'queued' AND run_after <= ?
			             ORDER BY priority, run_after, id LIMIT 1)
			   AND status = 'queued'
			 RETURNING *`
		)
		.get(now, now);
	return row ?? null;
}

export function heartbeat(db: Db, jobId: number, now: number, progress?: SyncProgress): void {
	if (progress) {
		db.prepare(`UPDATE sync_jobs SET heartbeat_at = ?, progress = ? WHERE id = ? AND status = 'running'`).run(
			now,
			JSON.stringify(progress),
			jobId
		);
	} else {
		db.prepare(`UPDATE sync_jobs SET heartbeat_at = ? WHERE id = ? AND status = 'running'`).run(now, jobId);
	}
}

function followUp(db: Db, job: JobRow, now: number): void {
	const fresh = db.prepare<{ rerun: number }>('SELECT rerun FROM sync_jobs WHERE id = ?').get(job.id);
	if (fresh?.rerun) {
		db.prepare(`INSERT INTO sync_jobs (user_id, kind, priority, run_after, created_at) VALUES (?, 'webhook', 0, ?, ?)`).run(
			job.user_id,
			now,
			now
		);
	}
}

export function complete(db: Db, job: JobRow, now: number): void {
	db.transaction(() => {
		db.prepare(`UPDATE sync_jobs SET status = 'done', finished_at = ?, error = NULL WHERE id = ?`).run(now, job.id);
		followUp(db, job, now);
	});
}

/**
 * A failed attempt goes back to the queue with backoff until MAX_ATTEMPTS.
 * `permanent` skips retries, e.g. when the user must reconnect.
 */
export function fail(db: Db, job: JobRow, error: string, now: number, permanent = false): void {
	db.transaction(() => {
		if (!permanent && job.attempts < MAX_ATTEMPTS) {
			const delay = BACKOFF[Math.min(job.attempts - 1, BACKOFF.length - 1)];
			db.prepare(`UPDATE sync_jobs SET status = 'queued', run_after = ?, error = ?, heartbeat_at = NULL WHERE id = ?`).run(
				now + delay,
				error,
				job.id
			);
		} else {
			db.prepare(`UPDATE sync_jobs SET status = 'failed', finished_at = ?, error = ? WHERE id = ?`).run(now, error, job.id);
			followUp(db, job, now);
		}
	});
}

/** Puts a running job back in the queue without spending an attempt, e.g. on worker shutdown. */
export function release(db: Db, job: JobRow, now: number): void {
	db.prepare(
		`UPDATE sync_jobs SET status = 'queued', attempts = MAX(attempts - 1, 0), run_after = ?, heartbeat_at = NULL
		 WHERE id = ? AND status = 'running'`
	).run(now, job.id);
}

/**
 * On worker boot, every running job belongs to a worker that no longer
 * exists (one worker process per database), e.g. after a redeploy. They go
 * straight back to the queue without spending an attempt.
 */
export function releaseOrphans(db: Db, now: number): number {
	return db
		.prepare(
			`UPDATE sync_jobs SET status = 'queued', attempts = MAX(attempts - 1, 0), run_after = ?, heartbeat_at = NULL
			 WHERE status = 'running'`
		)
		.run(now).changes;
}

/** Jobs whose worker stopped heartbeating are treated as a failed attempt. */
export function requeueStale(db: Db, now: number): number {
	const stale = db
		.prepare<JobRow>(`SELECT * FROM sync_jobs WHERE status = 'running' AND heartbeat_at < ?`)
		.all(now - STALE_AFTER);
	for (const job of stale) fail(db, job, 'worker stopped responding', now);
	return stale.length;
}

export function latestJob(db: Db, userId: number): JobRow | undefined {
	return db.prepare<JobRow>('SELECT * FROM sync_jobs WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId);
}
