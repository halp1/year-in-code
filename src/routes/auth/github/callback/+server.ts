/**
 * GitHub returns here after authorizing and after installing or changing the
 * app. A code is only exchanged with a matching state cookie. An install return
 * without a code just starts a sync for the signed-in user.
 */
import { error, redirect } from '@sveltejs/kit';
import { config } from '$lib/server/config';
import { nowSec } from '$lib/server/clock';
import { safeEqual } from '$lib/server/crypto';
import { getDb } from '$lib/server/db';
import { githubClientFor, installUrl, oauthApp } from '$lib/server/github';
import type { GhInstallation, GhUser } from '$lib/server/github/api';
import { exchangeCode } from '$lib/server/github/oauth';
import { enqueue } from '$lib/server/jobs/queue';
import { createSession, destroySession } from '$lib/server/sessions';
import { saveTokens } from '$lib/server/tokens';
import { upsertUser } from '$lib/server/users';
import { newState, setSessionCookie, STATE_COOKIE } from '../../cookies';
import type { RequestHandler } from './$types';

async function fetchUser(accessToken: string): Promise<GhUser> {
	const res = await fetch(`${config().github.apiBase}/user`, {
		headers: {
			accept: 'application/vnd.github+json',
			authorization: `Bearer ${accessToken}`,
			'x-github-api-version': '2022-11-28',
			'user-agent': 'in-code'
		},
		signal: AbortSignal.timeout(15_000)
	});
	if (!res.ok) throw new Error(`GitHub /user returned ${res.status}`);
	return (await res.json()) as GhUser;
}

/** The user's own account installation if there is one, else the first. */
function pickInstallation(installations: GhInstallation[], userId: number): number | null {
	const own = installations.find((i) => i.account?.id === userId);
	return (own ?? installations[0])?.id ?? null;
}

export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	const db = getDb();
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get(STATE_COOKIE);

	if (!code) {
		if (locals.user && url.searchParams.has('installation_id')) {
			try {
				const installations = await githubClientFor(db, locals.user.id).installations();
				db.prepare('UPDATE users SET installation_id = ? WHERE id = ?').run(
					pickInstallation(installations, locals.user.id),
					locals.user.id
				);
			} catch {
				// The webhook records the installation too.
			}
			enqueue(db, locals.user.id, 'initial', nowSec());
		}
		redirect(303, '/');
	}

	if (!state || !expected || !safeEqual(state, expected)) redirect(303, '/auth/github');
	cookies.delete(STATE_COOKIE, { path: '/auth' });

	const now = nowSec();
	let userId: number;
	let installationId: number | null;
	try {
		const tokens = await exchangeCode(oauthApp(), code, `${config().origin}/auth/github/callback`, now);
		const profile = await fetchUser(tokens.access);
		userId = profile.id;
		upsertUser(db, { id: profile.id, login: profile.login, name: profile.name, avatar_url: profile.avatar_url }, now);
		saveTokens(db, config().tokenKey, userId, tokens);

		const client = githubClientFor(db, userId);
		const [emails, installations] = await Promise.all([client.verifiedEmails(), client.installations()]);
		installationId = pickInstallation(installations, userId);
		db.prepare(
			`UPDATE users SET verified_emails = ?, installation_id = ?,
			   email = CASE WHEN email IN (SELECT value FROM json_each(?)) THEN email END,
			   email_opt_in = CASE WHEN email IN (SELECT value FROM json_each(?)) THEN email_opt_in ELSE 0 END
			 WHERE id = ?`
		).run(JSON.stringify(emails), installationId, JSON.stringify(emails), JSON.stringify(emails), userId);
	} catch (err) {
		console.error('github sign in failed', err instanceof Error ? err.message : err);
		error(502, 'GitHub sign in failed. Try again.');
	}

	destroySession(db, locals.sessionToken);
	const session = createSession(db, userId, now);
	setSessionCookie(cookies, session.token, session.expiresAt);

	if (installationId === null) redirect(303, installUrl(newState(cookies)));
	enqueue(db, userId, 'initial', now);
	redirect(303, '/');
};
