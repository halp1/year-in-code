/**
 * GitHub App user-token OAuth: code exchange, refresh and grant revocation.
 * Every call uses the user access token flow, so no app private key exists.
 */
import type { GithubTokens } from '../tokens.ts';

export interface OAuthApp {
	clientId: string;
	clientSecret: string;
	/** https://github.com, or the fake server in dev and tests. */
	webBase: string;
	apiBase: string;
}

export class OAuthError extends Error {
	readonly code: string;
	constructor(code: string, message: string) {
		super(message);
		this.code = code;
	}
}

interface TokenResponse {
	access_token?: string;
	expires_in?: number;
	refresh_token?: string;
	refresh_token_expires_in?: number;
	error?: string;
	error_description?: string;
}

async function tokenRequest(app: OAuthApp, params: Record<string, string>, now: number): Promise<GithubTokens> {
	const res = await fetch(`${app.webBase}/login/oauth/access_token`, {
		method: 'POST',
		headers: { accept: 'application/json', 'content-type': 'application/json' },
		body: JSON.stringify({ client_id: app.clientId, client_secret: app.clientSecret, ...params }),
		signal: AbortSignal.timeout(15_000)
	});
	let body: TokenResponse;
	try {
		body = (await res.json()) as TokenResponse;
	} catch {
		throw new OAuthError('bad_response', `token endpoint returned ${res.status}`);
	}
	if (!res.ok || body.error || !body.access_token) {
		throw new OAuthError(body.error ?? 'http_error', body.error_description ?? `token endpoint returned ${res.status}`);
	}
	return {
		access: body.access_token,
		accessExpiresAt: body.expires_in ? now + body.expires_in : null,
		refresh: body.refresh_token ?? null,
		refreshExpiresAt: body.refresh_token_expires_in ? now + body.refresh_token_expires_in : null
	};
}

export function authorizeUrl(app: OAuthApp, redirectUri: string, state: string): string {
	const u = new URL(`${app.webBase}/login/oauth/authorize`);
	u.searchParams.set('client_id', app.clientId);
	u.searchParams.set('redirect_uri', redirectUri);
	u.searchParams.set('state', state);
	return u.toString();
}

export function exchangeCode(app: OAuthApp, code: string, redirectUri: string, now: number) {
	return tokenRequest(app, { code, redirect_uri: redirectUri }, now);
}

export function refreshTokens(app: OAuthApp, refreshToken: string, now: number) {
	return tokenRequest(app, { grant_type: 'refresh_token', refresh_token: refreshToken }, now);
}

/** Revokes the user's authorization of the app. 404 means already gone. */
export async function deleteGrant(app: OAuthApp, accessToken: string): Promise<boolean> {
	const res = await fetch(`${app.apiBase}/applications/${encodeURIComponent(app.clientId)}/grant`, {
		method: 'DELETE',
		headers: {
			accept: 'application/vnd.github+json',
			authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64')}`,
			'content-type': 'application/json',
			'x-github-api-version': '2022-11-28'
		},
		body: JSON.stringify({ access_token: accessToken }),
		signal: AbortSignal.timeout(15_000)
	});
	return res.status === 204 || res.status === 404;
}
