import type { Cookies } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { randomToken } from '$lib/server/crypto';
import { SESSION_COOKIE } from '$lib/server/sessions';

export const STATE_COOKIE = 'oauth_state';

/** A fresh OAuth state, remembered for ten minutes in a cookie scoped to /auth. */
export function newState(cookies: Cookies): string {
	const state = randomToken(24);
	cookies.set(STATE_COOKIE, state, { path: '/auth', httpOnly: true, sameSite: 'lax', secure: !dev, maxAge: 600 });
	return state;
}

export function setSessionCookie(cookies: Cookies, token: string, expiresAt: number): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		expires: new Date(expiresAt * 1000)
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: !dev });
}
