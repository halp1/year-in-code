import { fail, redirect } from '@sveltejs/kit';
import { gate } from '$lib/server/access';
import { config } from '$lib/server/config';
import { nowMs, nowSec } from '$lib/server/clock';
import { getDb } from '$lib/server/db';
import { githubClientFor, oauthApp } from '$lib/server/github';
import { deleteGrant } from '$lib/server/github/oauth';
import { enqueue } from '$lib/server/jobs/queue';
import { destroySession } from '$lib/server/sessions';
import { deleteUser, extraIdentities, getUser, identityCandidates, verifiedEmails, type UserRow } from '$lib/server/users';
import { clearSessionCookie } from '../auth/cookies';
import { reposHref } from './links';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const REFRESH_EVERY = 6 * 60 * 60;

function signedIn(locals: App.Locals): UserRow {
	const user = locals.user && getUser(getDb(), locals.user.id);
	if (!user) redirect(303, '/');
	return user;
}

async function field(event: RequestEvent, name: string): Promise<string | null> {
	const v = (await event.request.formData()).get(name);
	return typeof v === 'string' ? v : null;
}

export const load: PageServerLoad = ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const user = signedIn(locals);
	const now = nowMs();
	const released = gate().released(now);
	const confirmed = new Set(extraIdentities(user));
	return {
		login: user.login,
		shareUrl: `${config().origin}/u/${user.login}`,
		share: user.share_enabled === 1,
		email: user.email,
		emailOn: user.email_opt_in === 1 && user.email !== null,
		verifiedEmails: verifiedEmails(user),
		candidates: identityCandidates(user).filter((c) => !confirmed.has(c.email.toLowerCase())),
		confirmedIdentities: [...confirmed],
		reposHref: reposHref(user),
		released,
		refreshAt: released ? (user.last_refresh_at ?? 0) + REFRESH_EVERY : null,
		now: Math.floor(now / 1000)
	};
};

export const actions: Actions = {
	share: async (event) => {
		const user = signedIn(event.locals);
		const on = (await field(event, 'on')) === '1';
		getDb().prepare('UPDATE users SET share_enabled = ? WHERE id = ?').run(on ? 1 : 0, user.id);
	},

	email: async (event) => {
		const user = signedIn(event.locals);
		const choice = (await field(event, 'email'))?.toLowerCase() ?? '';
		const db = getDb();
		if (choice === '') {
			db.prepare('UPDATE users SET email_opt_in = 0 WHERE id = ?').run(user.id);
			return;
		}
		if (!verifiedEmails(user).includes(choice)) return fail(400, { email: 'Pick one of your verified GitHub emails.' });
		db.prepare('UPDATE users SET email = ?, email_opt_in = 1 WHERE id = ?').run(choice, user.id);
	},

	identity: async (event) => {
		const user = signedIn(event.locals);
		const email = (await field(event, 'email'))?.toLowerCase() ?? '';
		if (!identityCandidates(user).some((c) => c.email.toLowerCase() === email)) return fail(400);
		const db = getDb();
		const next = [...new Set([...extraIdentities(user), email])];
		db.transaction(() => {
			db.prepare('UPDATE users SET extra_identities = ? WHERE id = ?').run(JSON.stringify(next), user.id);
			enqueue(db, user.id, 'refresh', nowSec());
		});
	},

	refresh: async (event) => {
		const user = signedIn(event.locals);
		if (!gate().released(nowMs())) return fail(403);
		const now = nowSec();
		const db = getDb();
		const ok =
			db
				.prepare('UPDATE users SET last_refresh_at = ? WHERE id = ? AND (last_refresh_at IS NULL OR last_refresh_at <= ?)')
				.run(now, user.id, now - REFRESH_EVERY).changes === 1;
		if (!ok) return fail(429, { refresh: 'Try again later.' });
		enqueue(db, user.id, 'refresh', now);
	},

	delete: async (event) => {
		const user = signedIn(event.locals);
		const db = getDb();
		try {
			const token = await githubClientFor(db, user.id).accessToken();
			await deleteGrant(oauthApp(), token);
		} catch (err) {
			console.error('grant revoke failed', err instanceof Error ? err.message : err);
		}
		destroySession(db, event.locals.sessionToken);
		deleteUser(db, user.id);
		clearSessionCookie(event.cookies);
		redirect(303, '/');
	}
};
