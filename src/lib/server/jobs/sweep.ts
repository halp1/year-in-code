/**
 * Release sweep: in the SWEEP_HOURS before release, every connected user whose
 * deck predates the window gets one fresh sync so decks are current at release.
 */
import type { Db } from '../db/driver.ts';
import { enqueue } from './queue.ts';

export function sweepWindow(releaseAtMs: number, sweepHours: number): { start: number; end: number } {
	const end = Math.floor(releaseAtMs / 1000);
	return { start: end - sweepHours * 3600, end };
}

/** Enqueues sweep jobs and returns the user ids it enqueued. Outside the window it does nothing. */
export function runSweep(db: Db, nowSec: number, releaseAtMs: number, sweepHours: number): number[] {
	const { start, end } = sweepWindow(releaseAtMs, sweepHours);
	if (nowSec < start || nowSec >= end) return [];
	const due = db
		.prepare<{ id: number }>(
			`SELECT u.id FROM users u
			 JOIN github_tokens t ON t.user_id = u.id
			 LEFT JOIN decks d ON d.user_id = u.id
			 WHERE u.needs_reauth = 0
			   AND (d.generated_at IS NULL OR d.generated_at < ?)
			   AND NOT EXISTS (SELECT 1 FROM sync_jobs j WHERE j.user_id = u.id AND j.status IN ('queued', 'running'))
			 ORDER BY u.id`
		)
		.all(start)
		.map((r) => r.id);
	for (const id of due) enqueue(db, id, 'sweep', nowSec);
	return due;
}
