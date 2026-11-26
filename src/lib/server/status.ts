/**
 * Builds the `/api/status` payload. Only sync state and the release clock leave
 * here, never deck numbers, and the shape is identical for every user.
 */
import type { Db } from './db/driver.ts';
import type { StatusPayload, SyncState } from '../status.ts';
import type { SyncProgress } from '../deck/types.ts';
import { config } from './config.ts';
import { gate } from './access.ts';
import { latestJob, type JobRow } from './jobs/queue.ts';
import type { UserRow } from './users.ts';

interface DeckSummary {
	commits: number;
	through_at: number;
}

function deckSummary(db: Db, userId: number): DeckSummary | null {
	const row = db
		.prepare<{ commits: number | null; through_at: number }>(
			`SELECT json_extract(data, '$.totals.commits') AS commits, through_at FROM decks WHERE user_id = ?`
		)
		.get(userId);
	return row ? { commits: row.commits ?? 0, through_at: row.through_at } : null;
}

function progressOf(job: JobRow): SyncProgress {
	try {
		const p = JSON.parse(job.progress ?? 'null') as Partial<SyncProgress> | null;
		return {
			repos_total: Number(p?.repos_total) || 0,
			repos_done: Number(p?.repos_done) || 0,
			current: typeof p?.current === 'string' ? p.current : null
		};
	} catch {
		return { repos_total: 0, repos_done: 0, current: null };
	}
}

export function syncState(user: UserRow, job: JobRow | undefined, deck: DeckSummary | null): SyncState {
	if (user.needs_reauth) return { state: 'needs_reauth' };
	if (job?.status === 'running') return { state: 'syncing', ...progressOf(job) };
	if (job?.status === 'queued') return { state: 'queued' };
	if (user.installation_id === null && !deck) return { state: 'no_installation' };
	if (job?.status === 'failed') return { state: 'failed', error: 'sync_failed' };
	if (deck) {
		if (deck.commits === 0) return { state: 'empty' };
		return { state: 'ready', through_at: new Date(deck.through_at * 1000).toISOString() };
	}
	return { state: 'queued' };
}

export function statusFor(db: Db, user: UserRow, nowMs: number): StatusPayload {
	return {
		sync: syncState(user, latestJob(db, user.id), deckSummary(db, user.id)),
		now: nowMs,
		release_at: config().releaseAtMs,
		released: gate().released(nowMs)
	};
}

