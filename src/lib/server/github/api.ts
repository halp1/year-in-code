/**
 * Authenticated GitHub REST client for one user. The access token is refreshed
 * when it is within five minutes of expiry. A failed refresh marks the user
 * `needs_reauth` and throws ReauthRequired.
 *
 * GitHub refresh tokens are single use, and the web and worker processes can
 * both refresh. A failed refresh first re-reads the stored tokens, because the
 * other process may already have rotated them.
 */
import type { Db } from '../db/driver.ts';
import { loadTokens, saveTokens, type GithubTokens } from '../tokens.ts';
import { refreshTokens, type OAuthApp } from './oauth.ts';

const REFRESH_MARGIN = 5 * 60;

export class ReauthRequired extends Error {
	constructor(reason: string) {
		super(`GitHub authorization needs renewing: ${reason}`);
	}
}

export class GithubHttpError extends Error {
	readonly status: number;
	readonly path: string;
	constructor(status: number, path: string) {
		super(`GitHub ${path} returned ${status}`);
		this.status = status;
		this.path = path;
	}
}

export interface GhUser {
	id: number;
	login: string;
	name: string | null;
	avatar_url: string | null;
}

export interface GhEmail {
	email: string;
	verified: boolean;
	primary: boolean;
}

export interface GhInstallation {
	id: number;
	account: { login: string; id: number } | null;
	app_slug?: string;
}

export interface GhRepo {
	id: number;
	name: string;
	full_name: string;
	private: boolean;
	fork: boolean;
	/** KB, as GitHub reports it. */
	size: number;
	pushed_at: string | null;
	default_branch: string;
}

export interface ClientDeps {
	db: Db;
	key: Buffer;
	app: OAuthApp;
	userId: number;
	now: () => number;
}

export class GithubClient {
	private tokens: GithubTokens | null = null;
	private refreshing: Promise<string> | null = null;
	private readonly deps: ClientDeps;

	constructor(deps: ClientDeps) {
		this.deps = deps;
	}

	/**
	 * A usable access token, refreshed if needed. Refresh tokens are single
	 * use, so concurrent callers share one in-flight refresh.
	 */
	accessToken(): Promise<string> {
		this.refreshing ??= this.freshToken().finally(() => (this.refreshing = null));
		return this.refreshing;
	}

	private async freshToken(): Promise<string> {
		const { db, key, app, userId, now } = this.deps;
		this.tokens ??= loadTokens(db, key, userId);
		if (!this.tokens) throw new ReauthRequired('no tokens stored');
		const t = this.tokens;
		if (t.accessExpiresAt === null || t.accessExpiresAt - now() > REFRESH_MARGIN) return t.access;

		if (!t.refresh || (t.refreshExpiresAt !== null && t.refreshExpiresAt <= now())) {
			this.markReauth();
			throw new ReauthRequired('refresh token expired');
		}
		try {
			this.tokens = await refreshTokens(app, t.refresh, now());
			saveTokens(db, key, userId, this.tokens);
			return this.tokens.access;
		} catch (err) {
			const stored = loadTokens(db, key, userId);
			if (stored && stored.refresh !== t.refresh && stored.accessExpiresAt !== null && stored.accessExpiresAt - now() > REFRESH_MARGIN) {
				this.tokens = stored;
				return stored.access;
			}
			this.markReauth();
			throw new ReauthRequired(err instanceof Error ? err.message : 'refresh failed');
		}
	}

	private markReauth(): void {
		this.deps.db.prepare('UPDATE users SET needs_reauth = 1 WHERE id = ?').run(this.deps.userId);
	}

	async get<T>(path: string): Promise<T> {
		const token = await this.accessToken();
		const res = await fetch(`${this.deps.app.apiBase}${path}`, {
			headers: {
				accept: 'application/vnd.github+json',
				authorization: `Bearer ${token}`,
				'x-github-api-version': '2022-11-28',
				'user-agent': 'in-code'
			},
			signal: AbortSignal.timeout(30_000)
		});
		if (res.status === 401) {
			this.markReauth();
			throw new ReauthRequired('token rejected');
		}
		if (!res.ok) throw new GithubHttpError(res.status, path);
		return (await res.json()) as T;
	}

	user(): Promise<GhUser> {
		return this.get<GhUser>('/user');
	}

	/**
	 * Empty when the App lacks the "Email addresses" account permission (403).
	 * Commits then match only the noreply forms and confirmed extra identities.
	 */
	async verifiedEmails(): Promise<string[]> {
		try {
			const emails = await this.get<GhEmail[]>('/user/emails?per_page=100');
			return emails.filter((e) => e.verified).map((e) => e.email.toLowerCase());
		} catch (err) {
			if (!(err instanceof GithubHttpError && err.status === 403)) throw err;
			console.warn('GitHub /user/emails returned 403. Grant the App the "Email addresses: Read-only" account permission.');
			return [];
		}
	}

	async installations(): Promise<GhInstallation[]> {
		const out: GhInstallation[] = [];
		for (let page = 1; page <= 10; page++) {
			const body = await this.get<{ installations: GhInstallation[] }>(`/user/installations?per_page=100&page=${page}`);
			out.push(...body.installations);
			if (body.installations.length < 100) break;
		}
		return out;
	}

	async installationRepos(installationId: number): Promise<GhRepo[]> {
		const out: GhRepo[] = [];
		for (let page = 1; page <= 100; page++) {
			const body = await this.get<{ repositories: GhRepo[] }>(
				`/user/installations/${installationId}/repositories?per_page=100&page=${page}`
			);
			out.push(...body.repositories);
			if (body.repositories.length < 100) break;
		}
		return out;
	}
}
