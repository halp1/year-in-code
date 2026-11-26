import { randomBytes } from 'node:crypto';
import { parseConfig, type Config } from '../src/lib/server/config.ts';
import type { Db } from '../src/lib/server/db/driver.ts';
import { upsertUser, type UserRow } from '../src/lib/server/users.ts';

export const TEST_ENV = {
	ORIGIN: 'http://localhost:5173',
	GITHUB_CLIENT_ID: 'cid',
	GITHUB_CLIENT_SECRET: 'csecret',
	GITHUB_APP_SLUG: 'in-code-test',
	GITHUB_WEBHOOK_SECRET: 'whsecret',
	TOKEN_ENC_KEY: randomBytes(32).toString('base64'),
	RELEASE_AT: '2026-12-15T17:00:00Z'
};

export function testConfig(overrides: Record<string, string> = {}): Config {
	return parseConfig({ ...TEST_ENV, ...overrides });
}

export function addUser(db: Db, id: number, login = `user${id}`): UserRow {
	return upsertUser(db, { id, login, name: null, avatar_url: null }, 1_700_000_000);
}
