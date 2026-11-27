import { describe, expect, test } from 'vitest';
import { redact } from '../src/lib/server/redact.ts';
import { selectCards } from '../src/lib/deck/cards.ts';
import { mixedDeck, PRIVATE_STRINGS } from './fixtures/deck/mixed.ts';

describe('redact', () => {
	const original = mixedDeck();
	const pub = redact(original);
	const json = JSON.stringify(pub);

	test('no private name, message, path, sha or email survives', () => {
		for (const s of PRIVATE_STRINGS) expect(json, s).not.toContain(s);
		expect(json).not.toMatch(/SECRET/i);
		expect(json).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
		expect(pub.identities).toEqual([]);
		expect(pub.skipped).toEqual([]);
		expect(pub.fun.top_words).toEqual([]);
		expect(pub.messages).toEqual({ openers: [['fix', 6, 6], ['add', 4, 4]], counted: 10, counted_public: 10, median_words: 5 });
	});

	test('private repos get stable aliases ordered by commits, used everywhere', () => {
		expect(pub.repos.map((r) => r.repo)).toEqual(['private repo 1', 'web', 'private repo 2', 'cli']);
		expect(pub.per_day_repos['2026-03-11']).toEqual([['private repo 2', 4], ['web', 2]]);
		expect(pub.busiest_day?.repos[0]).toEqual(['private repo 1', 5]);
		expect(pub.totals.repos_born).toEqual(['private repo 1', 'web']);
		expect(Object.keys(pub.excluded.other_author_commits).sort()).toEqual(['private repo 1', 'private repo 3', 'web']);
		expect(JSON.stringify(redact(mixedDeck()))).toBe(json);
	});

	test('dependent facts fall back to public data', () => {
		expect(pub.fun.funniest?.subject).toBe('oops i think this works');
		expect(pub.late_night.latest?.subject).toBe('fix: late public');
		expect(pub.top_files.map((f) => f.path)).toEqual(['src/app.ts']);
		expect(pub.fun.reverts).toEqual([]);
		expect(pub.fun.most_reverted).toBeNull();
		expect(pub.fun.biggest_commit).toMatchObject({ repo: 'private repo 1', subject: '', sha: '', lines: 1800 });
		expect(pub.first_commit).toMatchObject({ repo: 'private repo 1', subject: '' });
		expect(pub.last_commit?.subject).toBe('feat: ship it');
		expect(pub.busiest_day?.samples.map((s) => s.subject)).toEqual(['feat: public thing']);
		expect(pub.fun.shortest).toMatchObject({ repo: 'web', subject: 'wip' });
		expect(pub.fun.cleanup).toMatchObject({ repo: 'private repo 1', subject: '', sha: '', lines: 900 });
	});

	test('the redacted deck still selects a full, valid card list', () => {
		const cards = selectCards(pub);
		expect(cards).toEqual(selectCards(original));
		expect(cards[0]).toBe('cover');
		expect(cards.at(-1)).toBe('closing');
	});

	test('an all-private deck still renders without leaking', () => {
		const d = mixedDeck();
		for (const r of d.repos) r.private = true;
		for (const f of d.fun.feelings) f.private = true;
		d.late_night.samples.forEach((s) => (s.private = true));
		d.top_files.forEach((f) => (f.private = true));
		d.last_commit!.private = true;
		d.busiest_day!.samples.forEach((s) => (s.private = true));
		const all = redact(d);
		expect(JSON.stringify(all)).not.toMatch(/SECRET|ship it|public thing|app\.ts|oops/);
		expect(all.late_night.latest).toBeNull();
		expect(all.fun.funniest).toBeNull();
		expect(selectCards(all)).toContain('closing');
	});
});
