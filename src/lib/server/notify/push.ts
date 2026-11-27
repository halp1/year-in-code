/** Release web push through `web-push` with VAPID. */
import { sendNotification } from 'web-push';

export interface PushSubscriptionRow {
	endpoint: string;
	p256dh: string;
	auth: string;
}

/** `gone` means the push service no longer knows the subscription (404 or 410). */
export type PushSender = (sub: PushSubscriptionRow, payload: string) => Promise<{ ok: boolean; gone: boolean }>;

export const PUSH_TTL = 24 * 60 * 60;

export function webPushSender(vapid: { publicKey: string; privateKey: string; subject: string }): PushSender {
	return async (sub, payload) => {
		try {
			await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
				TTL: PUSH_TTL,
				vapidDetails: vapid,
				timeout: 15_000
			});
			return { ok: true, gone: false };
		} catch (err) {
			const status = (err as { statusCode?: number }).statusCode;
			if (status === 404 || status === 410) return { ok: false, gone: true };
			throw err;
		}
	};
}
