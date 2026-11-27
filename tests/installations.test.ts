import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useEnv } from '../src/lib/server/config.ts';
import { createMemoryDb } from '../src/lib/server/db/index.ts';
import { discoverInstallation } from '../src/lib/server/installations.ts';
import { claim, complete } from '../src/lib/server/jobs/queue.ts';
import { saveTokens } from '../src/lib/server/tokens.ts';
import { getUser } from '../src/lib/server/users.ts';
import { addUser, TEST_ENV } from './helpers.ts';

let installations: { id: number; account: { id: number; login: string } }[] = [];

beforeEach(() => {
	useEnv({ ...TEST_ENV, GITHUB_API_BASE: 'http://gh.test' });
	installations = [];
	vi.stubGlobal('fetch', async (url: string) => {
		if (String(url).startsWith('http://gh.test/user/installations')) return Response.json({ installations });
		return new Response('not found', { status: 404 });
	});
});
afterEach(() => vi.unstubAllGlobals());

test('an install GitHub never reported is found once, preferring the own account, and queues one sync', async () => {
	const db = createMemoryDb();
	addUser(db, 7, 'octo');
	saveTokens(db, Buffer.from(TEST_ENV.TOKEN_ENC_KEY, 'base64'), 7, { access: 'a', accessExpiresAt: null, refresh: null, refreshExpiresAt: null });
	const jobs = () => db.prepare('SELECT COUNT(*) AS n FROM sync_jobs WHERE user_id = 7').get();

	expect(await discoverInstallation(db, getUser(db, 7)!, 100)).toBe(false);
	expect(jobs()).toEqual({ n: 0 });

	installations = [
		{ id: 11, account: { id: 900, login: 'some-org' } },
		{ id: 22, account: { id: 7, login: 'octo' } }
	];
	expect(await discoverInstallation(db, getUser(db, 7)!, 100)).toBe(true);
	expect(getUser(db, 7)!.installation_id).toBe(22);
	expect(jobs()).toEqual({ n: 1 });

	// Known installation: no GitHub call, no second job, even after the first finishes.
	complete(db, claim(db, 100)!, 101);
	expect(await discoverInstallation(db, getUser(db, 7)!, 102)).toBe(false);
	expect(jobs()).toEqual({ n: 1 });
});
