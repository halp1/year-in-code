/**
 * SvelteKit's cross-site form check, moved into hooks so it can have one
 * exception. RFC 8058 one-click unsubscribe is a cross-site form POST from the
 * mail provider and is authenticated by its token, never by cookie.
 */
const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];
const EXEMPT = new Set(['/email/unsubscribe/one-click']);

export function isForbiddenCrossSiteForm(request: Request, url: URL): boolean {
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return false;
	const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	if (!FORM_TYPES.includes(type)) return false;
	if (request.headers.get('origin') === url.origin) return false;
	return !EXEMPT.has(url.pathname);
}
