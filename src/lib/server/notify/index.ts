/**
 * Release notifier. The worker calls `releaseTick` every 15 s. Once the release
 * moment passes, each eligible user gets at most one email and one push (all of
 * their devices in that one push). A `release_sends` row is claimed with
 * INSERT OR IGNORE before sending, so overlapping ticks or processes never send
 * twice. A crash mid-send leaves the row in `sending` and it is not retried.
 */
import type { Db } from '../db/driver.ts';
import { config } from '../config.ts';
import { resendBatchSender, type EmailMessage, type EmailSender } from './email.ts';
import { webPushSender, type PushSender, type PushSubscriptionRow } from './push.ts';

export type { EmailMessage, EmailSender, PushSender, PushSubscriptionRow };

export interface NotifyDeps {
	releaseAtMs: number;
	origin: string;
	deckYear: number;
	/** Null when email is not configured. */
	email: EmailSender | null;
	/** Null when VAPID is not configured. */
	push: PushSender | null;
	sleep: (ms: number) => Promise<void>;
}

export const EMAIL_CHUNK = 100;
const CHUNK_PAUSE_MS = 600;

function defaultDeps(): NotifyDeps {
	const c = config();
	return {
		releaseAtMs: c.releaseAtMs,
		origin: c.origin,
		deckYear: c.deckYear,
		email: c.email ? resendBatchSender(c.email) : null,
		push: c.vapid ? webPushSender(c.vapid) : null,
		sleep: (ms) => new Promise((r) => setTimeout(r, ms))
	};
}

function claim(db: Db, userId: number, channel: 'email' | 'push', now: number): boolean {
	return (
		db
			.prepare(`INSERT OR IGNORE INTO release_sends (user_id, channel, state, at) VALUES (?, ?, 'sending', ?)`)
			.run(userId, channel, now).changes === 1
	);
}

function mark(db: Db, userId: number, channel: 'email' | 'push', state: 'sent' | 'failed', now: number): void {
	db.prepare('UPDATE release_sends SET state = ?, at = ? WHERE user_id = ? AND channel = ?').run(state, now, userId, channel);
}

export function releaseEmail(
	d: Pick<NotifyDeps, 'origin' | 'deckYear'>,
	user: { email: string; unsubscribe_token: string }
): EmailMessage {
	const deck = `${d.origin}/deck`;
	const t = encodeURIComponent(user.unsubscribe_token);
	const unsubscribe = `${d.origin}/email/unsubscribe?t=${t}`;
	const title = `${d.deckYear} in code`;
	return {
		to: user.email,
		subject: `Your ${title} is ready`,
		text: `Your ${title} is ready.\n\n${deck}\n\nStop these emails: ${unsubscribe}\n`,
		html:
			`<p>Your ${title} is ready.</p>` +
			`<p><a href="${deck}">Open your deck</a></p>` +
			`<p style="color:#888;font-size:12px"><a href="${unsubscribe}" style="color:#888">Unsubscribe</a></p>`,
		headers: {
			'List-Unsubscribe': `<${d.origin}/email/unsubscribe/one-click?t=${t}>`,
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
		}
	};
}

async function sendEmails(db: Db, d: NotifyDeps, send: EmailSender, releaseSec: number, nowSec: number) {
	const candidates = db
		.prepare<{ id: number; email: string; unsubscribe_token: string }>(
			`SELECT u.id, u.email, u.unsubscribe_token FROM users u
			 WHERE u.email_opt_in = 1 AND u.email IS NOT NULL AND u.created_at < ?
			   AND NOT EXISTS (SELECT 1 FROM release_sends r WHERE r.user_id = u.id AND r.channel = 'email')
			 ORDER BY u.id`
		)
		.all(releaseSec);
	const claimed = candidates.filter((u) => claim(db, u.id, 'email', nowSec));

	for (let i = 0; i < claimed.length; i += EMAIL_CHUNK) {
		if (i > 0) await d.sleep(CHUNK_PAUSE_MS);
		const chunk = claimed.slice(i, i + EMAIL_CHUNK);
		let ok = false;
		try {
			ok = await send(chunk.map((u) => releaseEmail(d, u)));
		} catch (err) {
			console.error('release email batch failed', err instanceof Error ? err.message : err);
		}
		db.transaction(() => {
			for (const u of chunk) mark(db, u.id, 'email', ok ? 'sent' : 'failed', nowSec);
		});
	}
}

async function sendPushes(db: Db, d: NotifyDeps, send: PushSender, releaseSec: number, nowSec: number) {
	const users = db
		.prepare<{ id: number }>(
			`SELECT u.id FROM users u
			 WHERE u.created_at < ?
			   AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)
			   AND NOT EXISTS (SELECT 1 FROM release_sends r WHERE r.user_id = u.id AND r.channel = 'push')
			 ORDER BY u.id`
		)
		.all(releaseSec);
	const payload = JSON.stringify({ title: `${d.deckYear} in code`, body: 'Your deck is ready.', url: '/deck' });

	for (const { id } of users) {
		if (!claim(db, id, 'push', nowSec)) continue;
		const subs = db
			.prepare<PushSubscriptionRow>('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
			.all(id);
		const results = await Promise.all(
			subs.map(async (sub) => {
				try {
					const r = await send(sub, payload);
					if (r.gone) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
					return r.ok;
				} catch (err) {
					console.error('release push failed', err instanceof Error ? err.message : err);
					return false;
				}
			})
		);
		mark(db, id, 'push', results.some(Boolean) ? 'sent' : 'failed', nowSec);
	}
}

export async function releaseTick(db: Db, nowMs: number, deps: Partial<NotifyDeps> = {}): Promise<void> {
	const releaseAtMs = deps.releaseAtMs ?? config().releaseAtMs;
	if (nowMs < releaseAtMs) return;
	// Tests inject every dependency, so config is only read when something is missing.
	const complete = (['origin', 'deckYear', 'email', 'push', 'sleep'] as const).every((k) => k in deps);
	const d: NotifyDeps = complete ? ({ releaseAtMs, ...deps } as NotifyDeps) : { ...defaultDeps(), ...deps };
	const releaseSec = Math.floor(releaseAtMs / 1000);
	const nowSec = Math.floor(nowMs / 1000);
	if (d.email) await sendEmails(db, d, d.email, releaseSec, nowSec);
	if (d.push) await sendPushes(db, d, d.push, releaseSec, nowSec);
}
