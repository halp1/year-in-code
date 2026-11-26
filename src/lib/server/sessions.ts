/**
 * The cookie carries 32 random bytes and only their SHA-256 reaches disk, so a
 * leaked `sessions` row cannot be replayed. Expiry slides once a session is
 * past half its life.
 */
import type { Db } from './db/driver.ts';
import { randomToken, sha256Hex } from './crypto.ts';

export const SESSION_COOKIE = 'session';
export const SESSION_TTL = 30 * 24 * 60 * 60;

export interface SessionUser {
	id: number;
	login: string;
}

export interface ResolvedSession {
	user: SessionUser;
	expiresAt: number;
	refreshed: boolean;
}

export function createSession(db: Db, userId: number, now: number): { token: string; expiresAt: number } {
	const token = randomToken(32);
	const expiresAt = now + SESSION_TTL;
	db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256Hex(token), userId, expiresAt);
	return { token, expiresAt };
}

export function resolveSession(db: Db, token: string | undefined, now: number): ResolvedSession | null {
	if (!token) return null;
	const hash = sha256Hex(token);
	const row = db
		.prepare<{ expires_at: number; user_id: number; login: string }>(
			`SELECT s.expires_at, s.user_id, u.login FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
		)
		.get(hash);
	if (!row) return null;
	if (row.expires_at <= now) {
		db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
		return null;
	}
	let expiresAt = row.expires_at;
	const refreshed = expiresAt - now < SESSION_TTL / 2;
	if (refreshed) {
		expiresAt = now + SESSION_TTL;
		db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(expiresAt, hash);
	}
	return { user: { id: row.user_id, login: row.login }, expiresAt, refreshed };
}

export function destroySession(db: Db, token: string | undefined): void {
	if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256Hex(token));
}

export function deleteExpiredSessions(db: Db, now: number): number {
	return db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now).changes;
}
