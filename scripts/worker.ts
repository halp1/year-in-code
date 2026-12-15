#!/usr/bin/env node
/**
 * Background worker: runs sync jobs, the release sweep and the release notifier.
 *
 *   node scripts/worker.ts
 */
import { writeFile } from 'node:fs/promises';
import { config } from '../src/lib/server/config.ts';
import { getDb, closeDb } from '../src/lib/server/db/index.ts';
import { nowMs, nowSec } from '../src/lib/server/clock.ts';
import { ReauthRequired } from '../src/lib/server/github/api.ts';
import { claim, complete, fail, heartbeat, release, releaseOrphans, requeueStale, type JobRow } from '../src/lib/server/jobs/queue.ts';
import { runSweep } from '../src/lib/server/jobs/sweep.ts';
import { wipeWorkDir } from '../src/lib/server/collect/git.ts';
import { syncUser } from '../src/lib/server/collect/run.ts';
import { releaseTick } from '../src/lib/server/notify/index.ts';
import type { SyncProgress } from '../src/lib/deck/types.ts';

/** Read by the compose healthcheck. */
const ALIVE_FILE = '/tmp/worker-alive';
const POLL_MS = 2_000;
const HEARTBEAT_MS = 30_000;
const TICK_MS = 15_000;

const cfg = config();
const db = getDb();
await wipeWorkDir(cfg.workDir);

const orphans = releaseOrphans(db, nowSec());

const shutdown = new AbortController();
const running = new Map<number, Promise<void>>();

function log(message: string): void {
	console.log(`${new Date(nowMs()).toISOString()} ${message}`);
}

async function runJob(job: JobRow): Promise<void> {
	let progress: SyncProgress | undefined;
	// A failed write, e.g. SQLITE_FULL, only costs one update. The next beat retries.
	const beat = () => {
		try {
			heartbeat(db, job.id, nowSec(), progress);
		} catch (err) {
			log(`job ${job.id} heartbeat failed: ${err instanceof Error ? err.message : String(err)}`);
		}
	};
	const timer = setInterval(beat, HEARTBEAT_MS);
	try {
		const result = await syncUser(db, job.user_id, {
			signal: shutdown.signal,
			onProgress: (p) => {
				progress = p;
				beat();
			}
		});
		complete(db, job, nowSec());
		log(`job ${job.id} user ${job.user_id} ${job.kind}: ${JSON.stringify(result)}`);
	} catch (err) {
		if (shutdown.signal.aborted) {
			release(db, job, nowSec());
			log(`job ${job.id} interrupted by shutdown, back in the queue`);
			return;
		}
		const message = err instanceof Error ? err.message : String(err);
		fail(db, job, message, nowSec(), err instanceof ReauthRequired);
		log(`job ${job.id} user ${job.user_id} failed: ${message}`);
	} finally {
		clearInterval(timer);
	}
}

function fill(): void {
	while (!shutdown.signal.aborted && running.size < cfg.workerConcurrency) {
		const job = claim(db, nowSec());
		if (!job) return;
		log(`job ${job.id} user ${job.user_id} ${job.kind} attempt ${job.attempts}`);
		running.set(
			job.id,
			runJob(job)
				.catch((err) => log(`job ${job.id} could not be recorded: ${err instanceof Error ? err.message : String(err)}`))
				.finally(() => running.delete(job.id))
		);
	}
}

let lastTick = 0;
async function tick(): Promise<void> {
	const now = nowMs();
	if (now - lastTick < TICK_MS) return;
	lastTick = now;
	const swept = runSweep(db, Math.floor(now / 1000), cfg.releaseAtMs, cfg.sweepHours);
	if (swept.length) log(`sweep enqueued ${swept.length} users`);
	try {
		await releaseTick(db, now);
	} catch (err) {
		log(`release tick failed: ${err instanceof Error ? err.message : String(err)}`);
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((done) => {
		const t = setTimeout(done, ms);
		shutdown.signal.addEventListener('abort', () => (clearTimeout(t), done()), { once: true });
	});
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
	process.on(signal, () => {
		if (shutdown.signal.aborted) process.exit(1);
		log(`${signal}: stopping`);
		shutdown.abort();
	});
}

log(`worker started, concurrency ${cfg.workerConcurrency}${orphans ? `, resumed ${orphans} interrupted jobs` : ''}`);
while (!shutdown.signal.aborted) {
	try {
		const stale = requeueStale(db, nowSec());
		if (stale) log(`requeued ${stale} stale jobs`);
		fill();
		await tick();
	} catch (err) {
		log(`loop error: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
	}
	await writeFile(ALIVE_FILE, '').catch(() => {});
	await sleep(POLL_MS);
}

await Promise.allSettled(running.values());
closeDb();
log('worker stopped');
