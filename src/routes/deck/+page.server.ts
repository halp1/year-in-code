import { redirect } from '@sveltejs/kit';
import { gate } from '$lib/server/access';
import { nowMs } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { statusFor } from '$lib/server/status';
import { getDeck, getUser } from '$lib/server/users';
import { reposHref } from '../settings/links';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const now = nowMs();
	if (!locals.user || !gate().canViewOwnDeck(locals.user, now)) redirect(303, '/');
	const db = getDb();
	const user = getUser(db, locals.user.id);
	if (!user) redirect(303, '/');
	const deck = getDeck(db, user.id);
	const reposUrl = reposHref(user);
	if (!deck) return { data: null, owner: true as const, login: user.login, reposUrl, sync: statusFor(db, user, now).sync };
	return { data: deck.data, owner: true as const, login: user.login, reposUrl, sync: null };
};
