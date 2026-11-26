import { describe, expect, test } from 'vitest';
import { makeGate } from '../src/lib/server/access.ts';

const RELEASE = Date.parse('2026-12-15T17:00:00Z');
const BEFORE = RELEASE - 1;
const AFTER = RELEASE;
const ADMIN = { id: 1 };
const USER = { id: 2 };
const g = makeGate({ releaseAtMs: RELEASE, adminIds: new Set([ADMIN.id]) });

describe('release gate', () => {
	test.each([
		['signed out', null, BEFORE, false],
		['signed out', null, AFTER, false],
		['normal user', USER, BEFORE, false],
		['normal user', USER, AFTER, true],
		['admin', ADMIN, BEFORE, true],
		['admin', ADMIN, AFTER, true]
	])('own deck: %s at %s', (_label, viewer, now, want) => {
		expect(g.canViewOwnDeck(viewer, now)).toBe(want);
	});

	const owner = (id: number, share: boolean) => ({ id, share_enabled: share ? 1 : 0 });
	test.each([
		// viewer, owner, now, want
		['anyone before release, share on', null, owner(2, true), BEFORE, false],
		['owner before release', USER, owner(2, true), BEFORE, false],
		['admin viewing someone else before release', ADMIN, owner(2, true), BEFORE, false],
		['admin owner before release, share off', ADMIN, owner(1, false), BEFORE, true],
		['anyone after release, share on', null, owner(2, true), AFTER, true],
		['anyone after release, share off', null, owner(2, false), AFTER, false],
		['owner after release, share off', USER, owner(2, false), AFTER, false],
		['admin owner after release, share off', ADMIN, owner(1, false), AFTER, false]
	])('share page: %s', (_label, viewer, o, now, want) => {
		expect(g.canViewShare(viewer, o, now)).toBe(want);
	});
});
