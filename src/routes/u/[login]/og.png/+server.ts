import { error } from '@sveltejs/kit';
import { gate } from '$lib/server/access';
import { nowMs } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { renderOg } from '$lib/server/og/render';
import { redact } from '$lib/server/redact';
import { getDeck, getUserByLogin } from '$lib/server/users';

export async function GET({ params, locals }) {
	const db = getDb();
	const owner = getUserByLogin(db, params.login);
	if (!owner || !gate().canViewShare(locals.user, owner, nowMs())) error(404, 'Not found');
	const deck = getDeck(db, owner.id);
	if (!deck) error(404, 'Not found');

	const cached = db
		.prepare<{ generated_at: number; png: Uint8Array }>('SELECT generated_at, png FROM og_cache WHERE user_id = ?')
		.get(owner.id);
	let png: Uint8Array;
	if (cached && cached.generated_at === deck.row.generated_at) {
		png = cached.png;
	} else {
		png = await renderOg(owner.login, redact(deck.data));
		db.prepare(
			`INSERT INTO og_cache (user_id, generated_at, png) VALUES (?, ?, ?)
			 ON CONFLICT (user_id) DO UPDATE SET generated_at = excluded.generated_at, png = excluded.png`
		).run(owner.id, deck.row.generated_at, png);
	}
	return new Response(Buffer.from(png), {
		headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=600' }
	});
}
