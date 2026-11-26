import { redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { destroySession } from '$lib/server/sessions';
import { clearSessionCookie } from '../cookies';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => redirect(303, '/');

export const actions: Actions = {
	default: ({ cookies, locals }) => {
		destroySession(getDb(), locals.sessionToken);
		clearSessionCookie(cookies);
		redirect(303, '/');
	}
};
