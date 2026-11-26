import { error, json } from '@sveltejs/kit';
import { nowMs } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { statusFor } from '$lib/server/status';
import { getUser } from '$lib/server/users';
import { checkOrigin, NO_STORE } from '../guard';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ request, locals }) => {
	checkOrigin(request, false);
	const user = locals.user && getUser(getDb(), locals.user.id);
	if (!user) error(401, 'Sign in first');
	return json(statusFor(getDb(), user, nowMs()), { headers: NO_STORE });
};
