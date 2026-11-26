import { expect, test } from 'vitest';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import { latestJob } from '../src/lib/server/jobs/queue.ts';
import { loadTokens, saveTokens } from '../src/lib/server/tokens.ts';
import { getUser } from '../src/lib/server/users.ts';
import { handleWebhook, signatureFor, verifySignature } from '../src/lib/server/webhooks.ts';
import { addUser, testConfig } from './helpers.ts';

const SECRET = 'whsecret';
const BODY = JSON.stringify({ action: 'created', sender: { id: 1 } });
const good = signatureFor(SECRET, BODY);

test.each([
	['valid', good, BODY, true],
	['valid, uppercase hex', `sha256=${good.slice(7).toUpperCase()}`, BODY, true],
	['body changed', good, BODY.replace('created', 'deleted'), false],
	['wrong secret', signatureFor('other', BODY), BODY, false],
	['missing', null, BODY, false],
	['empty', '', BODY, false],
	['sha1 header format', `sha1=${good.slice(7)}`, BODY, false],
	['truncated', good.slice(0, -2), BODY, false]
])('signature %s', (_label, header, body, want) => {
	expect(verifySignature(SECRET, body, header)).toBe(want);
});

test('events resync or revoke only known senders and keep the deck', () => {
	const db = createMemoryDb();
	const key = testConfig().tokenKey;
	addUser(db, 1);
	saveTokens(db, key, 1, { access: 'a', accessExpiresAt: null, refresh: null, refreshExpiresAt: null });

	expect(handleWebhook(db, 'installation_repositories', { action: 'added', sender: { id: 99 } }, 100)).toBe('ignored');
	expect(handleWebhook(db, 'installation', { action: 'suspend', sender: { id: 1 } }, 100)).toBe('ignored');
	expect(latestJob(db, 1)).toBeUndefined();

	expect(handleWebhook(db, 'installation', { action: 'created', sender: { id: 1 }, installation: { id: 77 } }, 100)).toBe('resync');
	expect(latestJob(db, 1)?.kind).toBe('webhook');
	expect(getUser(db, 1)?.installation_id).toBe(77);

	expect(handleWebhook(db, 'github_app_authorization', { action: 'revoked', sender: { id: 1 } }, 200)).toBe('revoked');
	expect(loadTokens(db, key, 1)).toBeNull();
	expect(getUser(db, 1)?.needs_reauth).toBe(1);
});
