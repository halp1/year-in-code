import { expect, test } from 'vitest';
import { findCandidates, identityMatcher, type Identity } from '../src/lib/server/collect/identity.ts';

const me: Identity = {
	id: 4242,
	login: 'Halp',
	name: 'Josh Liu',
	verifiedEmails: ['haelpf@gmail.com'],
	extraIdentities: ['work@corp.example']
};

test.each([
	['haelpf@gmail.com', true],
	['HAELPF@Gmail.com', true],
	['4242+halp@users.noreply.github.com', true],
	['4242+Halp@users.noreply.github.com', true],
	['halp@users.noreply.github.com', true],
	['work@corp.example', true],
	['999+halp@users.noreply.github.com', false],
	['4242+someone@users.noreply.github.com', false],
	['halp@gmail.com', false],
	['', false]
])('identityMatcher(%s) is %s', (email, want) => {
	expect(identityMatcher(me)(email)).toBe(want);
});

test('candidates need a matching name, an unmatched email and five commits', () => {
	const commits = [
		...Array(5).fill({ name: 'halp', email: 'old@laptop.local' }),
		...Array(7).fill({ name: 'JOSH LIU', email: 'Josh@School.edu' }),
		...Array(4).fill({ name: 'Josh Liu', email: 'few@x.dev' }),
		...Array(9).fill({ name: 'halp', email: 'haelpf@gmail.com' }),
		...Array(9).fill({ name: 'Someone Else', email: 'else@x.dev' })
	];
	expect(findCandidates(commits, me)).toEqual([
		{ email: 'josh@school.edu', name: 'JOSH LIU', commits: 7 },
		{ email: 'old@laptop.local', name: 'halp', commits: 5 }
	]);
	expect(identityMatcher(me)('old@laptop.local')).toBe(false);
});
