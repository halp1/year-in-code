import { expect, test } from 'vitest';
import { isForbiddenCrossSiteForm } from '../src/lib/server/csrf.ts';

const ORIGIN = 'https://in-code.example';
const req = (method: string, path: string, type: string | null, origin: string | null) => {
	const headers = new Headers();
	if (type) headers.set('content-type', type);
	if (origin) headers.set('origin', origin);
	return [new Request(`${ORIGIN}${path}`, { method, headers, body: method === 'GET' ? undefined : 'x=1' }), new URL(`${ORIGIN}${path}`)] as const;
};

test.each([
	['same-origin form action', 'POST', '/settings?/share', 'application/x-www-form-urlencoded', ORIGIN, false],
	['cross-site form action', 'POST', '/settings?/delete', 'application/x-www-form-urlencoded', 'https://evil.example', true],
	['form post without Origin', 'POST', '/auth/logout', 'multipart/form-data', null, true],
	['text/plain cross-site', 'POST', '/settings', 'text/plain;charset=utf-8', 'https://evil.example', true],
	['one-click unsubscribe from a mail provider', 'POST', '/email/unsubscribe/one-click', 'application/x-www-form-urlencoded', null, false],
	['prefix of the exempt path is not exempt', 'POST', '/email/unsubscribe', 'application/x-www-form-urlencoded', null, true],
	['json webhook', 'POST', '/webhooks/github', 'application/json', null, false],
	['GET', 'GET', '/', null, 'https://evil.example', false]
])('%s', (_label, method, path, type, origin, forbidden) => {
	const [request, url] = req(method, path, type, origin);
	expect(isForbiddenCrossSiteForm(request, url)).toBe(forbidden);
});
