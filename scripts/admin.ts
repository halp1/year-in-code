#!/usr/bin/env node
/**
 * Server-side admin tasks.
 *
 *   node scripts/admin.ts list
 *   node scripts/admin.ts resync <login>
 *   node scripts/admin.ts jobs <login>
 */
import { getDb } from '../src/lib/server/db/index.ts';
import { nowSec } from '../src/lib/server/clock.ts';
import { enqueue, type JobRow } from '../src/lib/server/jobs/queue.ts';
import { getUserByLogin, type UserRow } from '../src/lib/server/users.ts';

const [command, login] = process.argv.slice(2);
const db = getDb();

const when = (sec: number | null) => (sec === null ? '-' : new Date(sec * 1000).toISOString().replace('.000', ''));

function userOrExit(name: string | undefined): UserRow {
	if (!name) usage();
	const user = getUserByLogin(db, name);
	if (!user) {
		console.error(`no user with login ${name}`);
		process.exit(1);
	}
	return user;
}

function usage(): never {
	console.error('usage: node scripts/admin.ts list | resync <login> | jobs <login>');
	process.exit(2);
}

switch (command) {
	case 'list': {
		const rows = db
			.prepare<{ id: number; login: string; needs_reauth: number; tokens: number; generated_at: number | null; status: string | null }>(
				`SELECT u.id, u.login, u.needs_reauth,
				   EXISTS (SELECT 1 FROM github_tokens t WHERE t.user_id = u.id) AS tokens,
				   d.generated_at,
				   (SELECT status FROM sync_jobs j WHERE j.user_id = u.id ORDER BY j.id DESC LIMIT 1) AS status
				 FROM users u LEFT JOIN decks d ON d.user_id = u.id ORDER BY u.login COLLATE NOCASE`
			)
			.all();
		console.table(
			rows.map((r) => ({
				id: r.id,
				login: r.login,
				connected: r.tokens ? (r.needs_reauth ? 'reauth' : 'yes') : 'no',
				deck: when(r.generated_at),
				last_job: r.status ?? '-'
			}))
		);
		break;
	}
	case 'resync': {
		const user = userOrExit(login);
		enqueue(db, user.id, 'webhook', nowSec());
		console.log(`queued a sync for ${user.login}`);
		break;
	}
	case 'jobs': {
		const user = userOrExit(login);
		const jobs = db.prepare<JobRow>('SELECT * FROM sync_jobs WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(user.id);
		console.table(
			jobs.map((j) => ({
				id: j.id,
				kind: j.kind,
				status: j.status,
				attempts: j.attempts,
				created: when(j.created_at),
				finished: when(j.finished_at),
				progress: j.progress ?? '',
				error: j.error ?? ''
			}))
		);
		break;
	}
	default:
		usage();
}
