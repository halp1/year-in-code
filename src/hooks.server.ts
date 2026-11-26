import type { Handle } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { config, useEnv } from '$lib/server/config';
import { getDb } from '$lib/server/db';
import { nowSec } from '$lib/server/clock';
import { SESSION_COOKIE, resolveSession } from '$lib/server/sessions';
import { isForbiddenCrossSiteForm } from '$lib/server/csrf';

useEnv(env);
// Fail at boot, not on the first request, when configuration is wrong.
config();
getDb();

export const handle: Handle = async ({ event, resolve }) => {
	if (!dev && isForbiddenCrossSiteForm(event.request, event.url)) {
		return new Response(`Cross-site ${event.request.method} form submissions are forbidden`, { status: 403 });
	}

	const token = event.cookies.get(SESSION_COOKIE);
	const session = resolveSession(getDb(), token, nowSec());
	event.locals.user = session?.user ?? null;
	event.locals.sessionToken = session ? token : undefined;

	if (session?.refreshed) {
		event.cookies.set(SESSION_COOKIE, token!, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: !dev,
			expires: new Date(session.expiresAt * 1000)
		});
	}

	const response = await resolve(event);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	if (!response.headers.has('X-Frame-Options')) response.headers.set('X-Frame-Options', 'DENY');
	return response;
};
