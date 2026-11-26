/** GitHub user tokens, sealed per user and field. */
import type { Db } from './db/driver.ts';
import { open, seal } from './crypto.ts';

export interface GithubTokens {
	access: string;
	accessExpiresAt: number | null;
	refresh: string | null;
	refreshExpiresAt: number | null;
}

interface Row {
	access_enc: string;
	access_expires_at: number | null;
	refresh_enc: string | null;
	refresh_expires_at: number | null;
}

export function saveTokens(db: Db, key: Buffer, userId: number, t: GithubTokens): void {
	db.prepare(
		`INSERT INTO github_tokens (user_id, access_enc, access_expires_at, refresh_enc, refresh_expires_at)
		 VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (user_id) DO UPDATE SET access_enc = excluded.access_enc, access_expires_at = excluded.access_expires_at,
		   refresh_enc = excluded.refresh_enc, refresh_expires_at = excluded.refresh_expires_at`
	).run(
		userId,
		seal(key, t.access, `access:${userId}`),
		t.accessExpiresAt,
		t.refresh === null ? null : seal(key, t.refresh, `refresh:${userId}`),
		t.refreshExpiresAt
	);
}

export function loadTokens(db: Db, key: Buffer, userId: number): GithubTokens | null {
	const row = db.prepare<Row>('SELECT * FROM github_tokens WHERE user_id = ?').get(userId);
	if (!row) return null;
	return {
		access: open(key, row.access_enc, `access:${userId}`),
		accessExpiresAt: row.access_expires_at,
		refresh: row.refresh_enc === null ? null : open(key, row.refresh_enc, `refresh:${userId}`),
		refreshExpiresAt: row.refresh_expires_at
	};
}

export function deleteTokens(db: Db, userId: number): void {
	db.prepare('DELETE FROM github_tokens WHERE user_id = ?').run(userId);
}
