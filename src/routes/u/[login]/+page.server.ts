import { error } from '@sveltejs/kit';
import { gate } from '$lib/server/access';
import { nowMs } from '$lib/server/clock';
import { config } from '$lib/server/config';
import { getDb } from '$lib/server/db';
import { redact } from '$lib/server/redact';
import { getDeck, getUserByLogin } from '$lib/server/users';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const db = getDb();
	const owner = getUserByLogin(db, params.login);
	if (!owner || !gate().canViewShare(locals.user, owner, nowMs())) error(404, 'Not found');
	const deck = getDeck(db, owner.id);
	if (!deck) error(404, 'Not found');
	return {
		data: redact(deck.data),
		login: owner.login,
		ogImage: `${config().origin}/u/${encodeURIComponent(owner.login)}/og.png`
	};
};
