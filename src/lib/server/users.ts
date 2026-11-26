import type { Db } from './db/driver.ts';
import type { DeckData, IdentityCandidate } from '../deck/types.ts';
import { randomToken } from './crypto.ts';

export interface UserRow {
	id: number;
	login: string;
	name: string | null;
	avatar_url: string | null;
	created_at: number;
	needs_reauth: number;
	share_enabled: number;
	email: string | null;
	email_opt_in: number;
	unsubscribe_token: string;
	extra_identities: string;
	verified_emails: string;
	identity_candidates: string;
	installation_id: number | null;
	last_refresh_at: number | null;
}

export interface GithubProfile {
	id: number;
	login: string;
	name: string | null;
	avatar_url: string | null;
}

export function upsertUser(db: Db, p: GithubProfile, now: number): UserRow {
	db.prepare(
		`INSERT INTO users (id, login, name, avatar_url, created_at, unsubscribe_token)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET login = excluded.login, name = excluded.name,
		   avatar_url = excluded.avatar_url, needs_reauth = 0`
	).run(p.id, p.login, p.name, p.avatar_url, now, randomToken(24));
	return getUser(db, p.id)!;
}

export function getUser(db: Db, id: number): UserRow | undefined {
	return db.prepare<UserRow>('SELECT * FROM users WHERE id = ?').get(id);
}

export function getUserByLogin(db: Db, login: string): UserRow | undefined {
	return db.prepare<UserRow>('SELECT * FROM users WHERE login = ? COLLATE NOCASE').get(login);
}

export function jsonList<T = string>(raw: string | null | undefined): T[] {
	try {
		const v = JSON.parse(raw ?? '[]');
		return Array.isArray(v) ? v : [];
	} catch {
		return [];
	}
}

export const verifiedEmails = (u: UserRow) => jsonList<string>(u.verified_emails);
export const extraIdentities = (u: UserRow) => jsonList<string>(u.extra_identities);
export const identityCandidates = (u: UserRow) => jsonList<IdentityCandidate>(u.identity_candidates);

export interface DeckRow {
	user_id: number;
	year: number;
	schema_version: number;
	data: string;
	generated_at: number;
	through_at: number;
}

export function getDeck(db: Db, userId: number): { row: DeckRow; data: DeckData } | null {
	const row = db.prepare<DeckRow>('SELECT * FROM decks WHERE user_id = ?').get(userId);
	if (!row) return null;
	return { row, data: JSON.parse(row.data) as DeckData };
}

export function saveDeck(db: Db, userId: number, data: DeckData, now: number): void {
	db.prepare(
		`INSERT INTO decks (user_id, year, schema_version, data, generated_at, through_at) VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (user_id) DO UPDATE SET year = excluded.year, schema_version = excluded.schema_version,
		   data = excluded.data, generated_at = excluded.generated_at, through_at = excluded.through_at`
	).run(userId, data.year, data.schema_version, JSON.stringify(data), now, Math.floor(Date.parse(data.through_at) / 1000));
	db.prepare('DELETE FROM og_cache WHERE user_id = ?').run(userId);
}

/** Removes every row that belongs to the user. Tables cascade from users. */
export function deleteUser(db: Db, userId: number): void {
	db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}
