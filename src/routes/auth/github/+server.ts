import { redirect } from '@sveltejs/kit';
import { config } from '$lib/server/config';
import { oauthApp } from '$lib/server/github';
import { authorizeUrl } from '$lib/server/github/oauth';
import { newState } from '../cookies';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ cookies }) => {
	const state = newState(cookies);
	redirect(303, authorizeUrl(oauthApp(), `${config().origin}/auth/github/callback`, state));
};
