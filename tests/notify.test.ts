import { expect, test } from 'vitest';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import type { Db } from '../src/lib/server/db/driver.ts';
import { releaseTick, type EmailMessage, type NotifyDeps, type PushSubscriptionRow } from '../src/lib/server/notify/index.ts';
import { upsertUser } from '../src/lib/server/users.ts';

const RELEASE = Date.parse('2026-12-15T17:00:00Z');
const RELEASE_SEC = RELEASE / 1000;

function user(db: Db, id: number, opts: { email?: string; createdAt?: number; subs?: string[] } = {}) {
	upsertUser(db, { id, login: `u${id}`, name: null, avatar_url: null }, opts.createdAt ?? RELEASE_SEC - 86_400);
	if (opts.email) db.prepare('UPDATE users SET email = ?, email_opt_in = 1 WHERE id = ?').run(opts.email, id);
	for (const endpoint of opts.subs ?? []) {
		db.prepare('INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)').run(
			endpoint,
			id,
			'p',
			'a',
			0
		);
	}
}

function fakes(goneEndpoints: string[] = []) {
	const emails: EmailMessage[][] = [];
	const pushes: { sub: PushSubscriptionRow; payload: string }[] = [];
	const deps: NotifyDeps = {
		releaseAtMs: RELEASE,
		origin: 'https://in-code.test',
		deckYear: 2026,
		email: async (batch) => {
			emails.push(batch);
			return true;
		},
		push: async (sub, payload) => {
			pushes.push({ sub, payload });
			const gone = goneEndpoints.includes(sub.endpoint);
			return { ok: !gone, gone };
		},
		sleep: async () => {}
	};
	return { deps, emails, pushes };
}

test('nothing is sent before release', async () => {
	const db = createMemoryDb();
	user(db, 1, { email: 'a@x.test', subs: ['https://push.test/1'] });
	const f = fakes();
	await releaseTick(db, RELEASE - 1, f.deps);
	expect(f.emails).toHaveLength(0);
	expect(f.pushes).toHaveLength(0);
	expect(db.prepare('SELECT COUNT(*) AS n FROM release_sends').get()).toEqual({ n: 0 });
});

test('two ticks send one email and one push per user, dead endpoints are removed, late users are skipped', async () => {
	const db = createMemoryDb();
	user(db, 1, { email: 'one@x.test', subs: ['https://push.test/1a', 'https://push.test/1b'] });
	user(db, 2, { email: 'two@x.test' });
	user(db, 3, { subs: ['https://push.test/3'] });
	user(db, 4, { email: 'late@x.test', subs: ['https://push.test/4'], createdAt: RELEASE_SEC + 60 });
	user(db, 5);
	db.prepare('UPDATE users SET email = ?, email_opt_in = 0 WHERE id = 5').run('optedout@x.test');
	for (let id = 100; id < 205; id++) user(db, id, { email: `bulk${id}@x.test` });

	const f = fakes(['https://push.test/1b']);
	await releaseTick(db, RELEASE, f.deps);
	await releaseTick(db, RELEASE + 15_000, f.deps);

	const recipients = f.emails.flat().map((m) => m.to);
	expect(f.emails.map((b) => b.length)).toEqual([100, 7]);
	expect(new Set(recipients).size).toBe(recipients.length);
	expect(recipients).toEqual(expect.arrayContaining(['one@x.test', 'two@x.test']));
	expect(recipients).not.toContain('late@x.test');
	expect(recipients).not.toContain('optedout@x.test');

	const one = f.emails[0].find((m) => m.to === 'one@x.test')!;
	expect(one.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
	expect(one.headers['List-Unsubscribe']).toMatch(/^<https:\/\/in-code\.test\/email\/unsubscribe\/one-click\?t=.+>$/);

	expect(f.pushes.map((p) => p.sub.endpoint).sort()).toEqual(['https://push.test/1a', 'https://push.test/1b', 'https://push.test/3']);
	expect(JSON.parse(f.pushes[0].payload).url).toBe('/deck');
	const endpoints = db.prepare<{ endpoint: string }>('SELECT endpoint FROM push_subscriptions ORDER BY endpoint').all();
	expect(endpoints.map((e) => e.endpoint)).toEqual(['https://push.test/1a', 'https://push.test/3', 'https://push.test/4']);

	const sends = db.prepare<{ user_id: number; channel: string; state: string }>(
		`SELECT user_id, channel, state FROM release_sends WHERE user_id < 100 ORDER BY user_id, channel`
	).all();
	expect(sends).toEqual([
		{ user_id: 1, channel: 'email', state: 'sent' },
		{ user_id: 1, channel: 'push', state: 'sent' },
		{ user_id: 2, channel: 'email', state: 'sent' },
		{ user_id: 3, channel: 'push', state: 'sent' }
	]);
});

test('a channel with no configured sender is skipped without claiming', async () => {
	const db = createMemoryDb();
	user(db, 1, { email: 'a@x.test', subs: ['https://push.test/1'] });
	const f = fakes();
	await releaseTick(db, RELEASE, { ...f.deps, email: null });
	expect(f.pushes).toHaveLength(1);
	expect(db.prepare(`SELECT COUNT(*) AS n FROM release_sends WHERE channel = 'email'`).get()).toEqual({ n: 0 });
});
