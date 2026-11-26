import type { Db } from '../db/driver.ts';
import { config } from '../config.ts';
import { nowSec } from '../clock.ts';
import { GithubClient } from './api.ts';
import type { OAuthApp } from './oauth.ts';

export function oauthApp(): OAuthApp {
	const c = config();
	return { clientId: c.github.clientId, clientSecret: c.github.clientSecret, webBase: c.github.webBase, apiBase: c.github.apiBase };
}

export function githubClientFor(db: Db, userId: number): GithubClient {
	return new GithubClient({ db, key: config().tokenKey, app: oauthApp(), userId, now: nowSec });
}

/** Where a user installs the app or changes which repos it can read. GitHub returns to the callback afterwards. */
export function installUrl(state?: string): string {
	const c = config();
	const u = new URL(`${c.github.webBase}/apps/${encodeURIComponent(c.github.appSlug)}/installations/new`);
	if (state) u.searchParams.set('state', state);
	return u.toString();
}
