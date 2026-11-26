import { config } from '$lib/server/config';
import { nowSec } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { handleWebhook, verifySignature, type WebhookPayload } from '$lib/server/webhooks';
import type { RequestHandler } from './$types';

const MAX_BODY = 5 * 1024 * 1024;

export const POST: RequestHandler = async ({ request }) => {
	const body = new Uint8Array(await request.arrayBuffer());
	if (body.byteLength > MAX_BODY) return new Response(null, { status: 413 });
	if (!verifySignature(config().github.webhookSecret, body, request.headers.get('x-hub-signature-256'))) {
		return new Response(null, { status: 401 });
	}
	const event = request.headers.get('x-github-event') ?? '';
	let payload: WebhookPayload;
	try {
		payload = JSON.parse(new TextDecoder().decode(body)) as WebhookPayload;
	} catch {
		return new Response(null, { status: 400 });
	}
	const outcome = handleWebhook(getDb(), event, payload, nowSec());
	return new Response(null, { status: outcome === 'ignored' ? 204 : 202 });
};
