import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { nowSec } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { checkOrigin, NO_STORE } from '../guard';
import type { RequestEvent, RequestHandler } from './$types';

const MAX_SUBSCRIPTIONS = 10;

const endpoint = z.url().startsWith('https://').max(2048);
const subscribeBody = z.object({
	endpoint,
	keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) })
});
const unsubscribeBody = z.object({ endpoint });

async function guarded<T>(event: RequestEvent, schema: z.ZodType<T>): Promise<{ userId: number; body: T }> {
	checkOrigin(event.request, true);
	if (!event.locals.user) error(401, 'Sign in first');
	const parsed = schema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) error(400, 'Bad subscription');
	return { userId: event.locals.user.id, body: parsed.data };
}

export const POST: RequestHandler = async (event) => {
	const { userId, body } = await guarded(event, subscribeBody);
	const db = getDb();
	db.transaction(() => {
		db.prepare(
			`INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`
		).run(body.endpoint, userId, body.keys.p256dh, body.keys.auth, nowSec());
		db.prepare(
			`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint NOT IN
			   (SELECT endpoint FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`
		).run(userId, userId, MAX_SUBSCRIPTIONS);
	});
	return json({ ok: true }, { status: 201, headers: NO_STORE });
};

export const DELETE: RequestHandler = async (event) => {
	const { userId, body } = await guarded(event, unsubscribeBody);
	getDb().prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(body.endpoint, userId);
	return new Response(null, { status: 204, headers: NO_STORE });
};
