import { error, json } from '@sveltejs/kit';
import { nowMs, nowSec } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { statusFor } from '$lib/server/status';
import { discoverInstallation } from '$lib/server/installations';
import { getUser } from '$lib/server/users';
import { checkOrigin, NO_STORE } from '../guard';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, locals }) => {
	checkOrigin(request, false);
	let user = locals.user && getUser(getDb(), locals.user.id);
	if (!user) error(401, 'Sign in first');
	if (await discoverInstallation(getDb(), user, nowSec())) user = getUser(getDb(), user.id)!;
	return json(statusFor(getDb(), user, nowMs()), { headers: NO_STORE });
};
