import { fail, redirect } from '@sveltejs/kit';
import { gate } from '$lib/server/access';
import { config } from '$lib/server/config';
import { nowMs, nowSec } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { enqueue, latestJob } from '$lib/server/jobs/queue';
import { statusFor } from '$lib/server/status';
import { discoverInstallation } from '$lib/server/installations';
import { getUser } from '$lib/server/users';
import { reposHref } from './settings/links';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const c = config();
	const now = nowMs();
	const base = { now, releaseAt: c.releaseAtMs, released: gate().released(now), year: c.deckYear };
	let user = locals.user && getUser(getDb(), locals.user.id);
	if (!user) return { ...base, account: null };
	if (await discoverInstallation(getDb(), user, nowSec())) user = getUser(getDb(), user.id)!;
	return {
		...base,
		account: {
			login: user.login,
			status: statusFor(getDb(), user, now),
			email: user.email ? { address: user.email, on: user.email_opt_in === 1 } : null,
			reposHref: reposHref(user)
		}
	};
};

export const actions: Actions = {
	retry: ({ locals }) => {
		if (!locals.user) redirect(303, '/');
		const db = getDb();
		if (latestJob(db, locals.user.id)?.status !== 'failed') return fail(409);
		enqueue(db, locals.user.id, 'refresh', nowSec());
	},
	email: async ({ locals, request }) => {
		if (!locals.user) redirect(303, '/');
		const on = (await request.formData()).get('on') === '1';
		getDb().prepare('UPDATE users SET email_opt_in = ? WHERE id = ? AND email IS NOT NULL').run(on ? 1 : 0, locals.user.id);
	}
};
