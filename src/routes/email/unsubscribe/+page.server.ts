import { fail } from '@sveltejs/kit';
import { tokenKnown, unsubscribe } from './unsubscribe';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const token = url.searchParams.get('t');
	return { token: tokenKnown(token) ? token : null };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const token = (await request.formData()).get('t');
		if (typeof token !== 'string' || !unsubscribe(token)) return fail(400, { done: false });
		return { done: true };
	}
};
