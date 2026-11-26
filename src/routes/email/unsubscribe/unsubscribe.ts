import { getDb } from '$lib/server/db';

/** Opts the token's owner out of release email. False when the token matches nobody. */
export function unsubscribe(token: string | null): boolean {
	if (!token || token.length > 128) return false;
	return getDb().prepare('UPDATE users SET email_opt_in = 0 WHERE unsubscribe_token = ?').run(token).changes === 1;
}

export function tokenKnown(token: string | null): boolean {
	if (!token || token.length > 128) return false;
	return getDb().prepare('SELECT 1 FROM users WHERE unsubscribe_token = ?').get(token) !== undefined;
}
