import { error } from '@sveltejs/kit';
import { config } from '$lib/server/config';

export const NO_STORE = { 'cache-control': 'no-store' };

/** Rejects a request whose Origin header names another site. `required` also rejects a missing Origin. */
export function checkOrigin(request: Request, required: boolean): void {
	const origin = request.headers.get('origin');
	if (origin === null ? required : origin !== config().origin) error(403, 'Forbidden');
}
