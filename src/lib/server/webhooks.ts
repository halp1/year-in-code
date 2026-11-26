/**
 * GitHub webhook verification and handling. `X-Hub-Signature-256` is
 * `sha256=` plus the hex HMAC-SHA256 of the raw body under the webhook secret.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Db } from './db/driver.ts';
import { enqueue } from './jobs/queue.ts';
import { deleteTokens } from './tokens.ts';

export function signatureFor(secret: string, body: Uint8Array | string): string {
	return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

export function verifySignature(secret: string, body: Uint8Array | string, header: string | null | undefined): boolean {
	if (!header || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false;
	const want = Buffer.from(signatureFor(secret, body).slice(7), 'hex');
	const got = Buffer.from(header.slice(7), 'hex');
	return got.length === want.length && timingSafeEqual(got, want);
}

export interface WebhookPayload {
	action?: string;
	sender?: { id?: number };
	installation?: { id?: number };
}

export type WebhookOutcome = 'resync' | 'revoked' | 'ignored';

/** Applies one verified event. Unknown senders and events are ignored. */
export function handleWebhook(db: Db, event: string, payload: WebhookPayload, now: number): WebhookOutcome {
	const senderId = payload.sender?.id;
	if (typeof senderId !== 'number') return 'ignored';
	const user = db.prepare<{ id: number }>('SELECT id FROM users WHERE id = ?').get(senderId);
	if (!user) return 'ignored';
	const installationId = typeof payload.installation?.id === 'number' ? payload.installation.id : null;

	const resync =
		event === 'installation_repositories' ||
		(event === 'installation' && (payload.action === 'created' || payload.action === 'new_permissions_accepted'));
	if (resync) {
		db.transaction(() => {
			if (installationId !== null) db.prepare('UPDATE users SET installation_id = ? WHERE id = ?').run(installationId, user.id);
			enqueue(db, user.id, 'webhook', now);
		});
		return 'resync';
	}

	const revoked =
		(event === 'installation' && payload.action === 'deleted') ||
		(event === 'github_app_authorization' && payload.action === 'revoked');
	if (revoked) {
		db.transaction(() => {
			deleteTokens(db, user.id);
			db.prepare('UPDATE users SET needs_reauth = 1 WHERE id = ?').run(user.id);
			if (event === 'installation' && installationId !== null) {
				db.prepare('UPDATE users SET installation_id = NULL WHERE id = ? AND installation_id = ?').run(user.id, installationId);
			}
		});
		return 'revoked';
	}
	return 'ignored';
}
