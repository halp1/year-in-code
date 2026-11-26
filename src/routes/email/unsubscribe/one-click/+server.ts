/**
 * RFC 8058 one-click unsubscribe. Mail providers POST
 * `List-Unsubscribe=One-Click` here cross-site, as urlencoded or multipart, so
 * this route is exempt from the form CSRF check in hooks. It only turns email off.
 */
import { unsubscribe } from '../unsubscribe';
import type { RequestHandler } from './$types';

async function isOneClick(request: Request): Promise<boolean> {
	try {
		return (await request.formData()).get('List-Unsubscribe') === 'One-Click';
	} catch {
		return false;
	}
}

export const POST: RequestHandler = async ({ url, request }) => {
	if (!(await isOneClick(request))) return new Response('Bad request', { status: 400 });
	unsubscribe(url.searchParams.get('t'));
	return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
};
