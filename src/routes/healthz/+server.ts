import { getDb } from '$lib/server/db';

export function GET() {
	try {
		getDb().prepare('SELECT 1').get();
		return new Response('ok', { headers: { 'cache-control': 'no-store' } });
	} catch {
		return new Response('db unavailable', { status: 503 });
	}
}
