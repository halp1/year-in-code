import { expect, test } from 'vitest';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import { claim, enqueue } from '../src/lib/server/jobs/queue.ts';
import { runSweep } from '../src/lib/server/jobs/sweep.ts';
import { saveTokens } from '../src/lib/server/tokens.ts';
import { saveDeck } from '../src/lib/server/users.ts';
import { aggregate } from '../src/lib/server/collect/aggregate.ts';
import { addUser } from './helpers.ts';

const RELEASE = Date.parse('2026-12-15T17:00:00Z');
const R = RELEASE / 1000;
const HOURS = 24;
const START = R - HOURS * 3600;
const key = Buffer.alloc(32, 7);

test('sweep enqueues stale connected users only inside the window', () => {
	const db = createMemoryDb();
	const deck = aggregate({ year: 2026, generated: 'g', throughAt: '2026-12-01T00:00:00Z', repos: [], isUser: () => false, skipped: [] });
	const connect = (id: number) => {
		addUser(db, id);
		saveTokens(db, key, id, { access: 'a', accessExpiresAt: null, refresh: null, refreshExpiresAt: null });
	};
	connect(1); // no deck
	connect(2);
	saveDeck(db, 2, deck, START - 1); // deck from before the window
	connect(3);
	saveDeck(db, 3, deck, START + 10); // already fresh
	connect(4);
	db.prepare('UPDATE users SET needs_reauth = 1 WHERE id = 4').run();
	addUser(db, 5); // never connected
	connect(6);
	enqueue(db, 6, 'initial', START); // already has an active job

	expect(runSweep(db, START - 1, RELEASE, HOURS)).toEqual([]);
	expect(runSweep(db, R, RELEASE, HOURS)).toEqual([]);
	expect(runSweep(db, START + 60, RELEASE, HOURS)).toEqual([1, 2]);
	expect(runSweep(db, START + 120, RELEASE, HOURS)).toEqual([]);

	const kinds = db.prepare<{ user_id: number; kind: string }>('SELECT user_id, kind FROM sync_jobs ORDER BY user_id').all();
	expect(kinds.map((k) => [k.user_id, k.kind])).toEqual([[1, 'sweep'], [2, 'sweep'], [6, 'initial']]);
	expect(claim(db, START + 120)?.user_id).toBe(6);
});
