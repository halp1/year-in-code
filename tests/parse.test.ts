import { describe, expect, test } from 'vitest';
import { aggregate, longestStreak } from '../src/lib/server/collect/aggregate.ts';
import { commitType, feelingHits, isGenerated, langOf, opener } from '../src/lib/server/collect/classify.ts';
import { parseLog, resolvePath, wallClock, type RawCommit } from '../src/lib/server/collect/parse.ts';

test.each([
	['src/game2/search.rs', 'src/game2/search.rs'],
	['src/{ => apps}/bench/main.rs', 'src/apps/bench/main.rs'],
	['src/{apps => }/bench/main.rs', 'src/bench/main.rs'],
	['{old => new}/a.ts', 'new/a.ts'],
	['old.md => docs/new.md', 'docs/new.md'],
	['plugins/{badge/src => mini-window/lib}/index.ts', 'plugins/mini-window/lib/index.ts']
])('resolvePath(%s)', (raw, want) => {
	expect(resolvePath(raw)).toBe(want);
});

test.each([
	['moch/src/game/bot.ts', 'TypeScript', false],
	['Cargo.lock', 'Lockfile', false],
	['hw/board.kicad_pcb', 'KiCad', false],
	['decompiled/game-engine/functions/battle/00e9a000_battleModeUpdate.asm', 'Assembly', true],
	['data/mimic/rounds.0.json', 'JSON', true],
	['.build/arm64-apple-macosx/debug/ModuleCache/x.pcm', 'Other', true],
	['Makefile', 'Build', false],
	['.gitignore', 'Other', false],
	['web/dist/app.min.js', 'JavaScript', true]
])('langOf(%s) is %s, generated %s', (path, lang, generated) => {
	expect(langOf(path)).toBe(lang);
	expect(isGenerated(path)).toBe(generated);
});

test.each([
	['feat(ui): add thing', false, 'feat'],
	['Fix!: breaking', false, 'fix'],
	['wip: stuff', false, 'freeform'],
	['Revert "feat: x"', false, 'revert'],
	['Merge branch main', true, 'merge'],
	['just words', false, 'freeform']
])('commitType(%s)', (subject, merge, want) => {
	expect(commitType(subject, merge)).toBe(want);
});

test.each([
	['idk whats going on again', 1],
	['oops i think this actually works idk', 4],
	['fix the bigger thing', 0],
	['IDK, no clue', 2]
])('feelingHits(%s)', (subject, hits) => {
	expect(feelingHits(subject)).toBe(hits);
});

test.each<[string, boolean, string | null]>([
	['feat(parser): add numstat', false, 'feat'],
	['Fixed the login redirect', false, 'fix'],
	['fixes #12', false, 'fix'],
	['Updating deps', false, 'update'],
	['Removed dead code', false, 'remove'],
	['formatting pass', false, 'format'],
	['stopped the crash', false, 'stopped'],
	['tries a new cache', false, 'try'],
	['WIP', false, 'wip'],
	['parser: handle empty input', false, 'handle'],
	['- tidy up', false, 'tidy'],
	['Initial commit', false, 'initial'],
	["Merge branch 'main'", true, null],
	['🚀', false, null],
	['v1.2.3', false, null]
])('opener(%j)', (subject, merge, want) => {
	expect(opener(subject, merge)).toBe(want);
});

describe('longestStreak', () => {
	test.each([
		[['2026-01-01', '2026-01-02', '2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-09'], { days: 3, start: '2026-01-05', end: '2026-01-07' }],
		[['2026-03-01', '2026-03-02', '2026-03-09', '2026-03-10'], { days: 2, start: '2026-03-01', end: '2026-03-02' }],
		[['2026-10-30', '2026-10-31', '2026-11-01'], { days: 3, start: '2026-10-30', end: '2026-11-01' }],
		[['2026-03-07', '2026-03-08', '2026-03-09'], { days: 3, start: '2026-03-07', end: '2026-03-09' }],
		[[], null]
	])('%j', (days, want) => {
		expect(longestStreak(days)).toEqual(want);
	});
});

test('wallClock keeps the author offset digits', () => {
	expect(wallClock('2026-01-04T23:30:00-08:00')).toMatchObject({ date: '2026-01-04', time: '23:30', hour: 23, weekday: 6 });
	expect(wallClock('2026-01-05T02:10:00+09:00')).toMatchObject({ date: '2026-01-05', time: '02:10', hour: 2, weekday: 0 });
});

test('parseLog reads records, renames, binaries, merges and trailers', () => {
	const rec = (fields: string[], body: string) => '\x1e' + fields.join('\x1f') + '\n' + body;
	const out =
		rec(['a'.repeat(40), 'Ann', 'ann@x.dev', '2026-02-01T10:00:00+01:00', 'p1 p2', 'Merge branch x', ''], '\n') +
		rec(
			['b'.repeat(40), 'Ann', 'ann@x.dev', '2026-02-02T11:00:00-05:00', 'p1', 'feat: tabs\tand stuff', 'Claude <c@x>\x1dBob <b@x>'],
			'\n3\t1\tsrc/{a => b}/x.ts\n-\t-\timg.png\n'
		) +
		'\x1etruncated';
	const [merge, feat] = parseLog(out);
	expect(parseLog(out)).toHaveLength(2);
	expect(merge.parents).toEqual(['p1', 'p2']);
	expect(merge.files).toEqual([]);
	expect(feat.subject).toBe('feat: tabs\tand stuff');
	expect(feat.coauthors).toEqual(['Claude <c@x>', 'Bob <b@x>']);
	expect(feat.files).toEqual([
		{ path: 'src/b/x.ts', add: 3, rem: 1, binary: false },
		{ path: 'img.png', add: 0, rem: 0, binary: true }
	]);
});

test('aggregate with zero commits returns the empty shape', () => {
	const stranger: RawCommit = {
		sha: 'c'.repeat(40), name: 'X', email: 'x@x', iso: '2026-05-05T10:00:00+00:00', parents: [], subject: 's', coauthors: [], files: []
	};
	const deck = aggregate({
		year: 2026,
		generated: '2026-11-26T00:00:00.000Z',
		throughAt: '2026-11-26T00:00:00.000Z',
		repos: [{ repo: 'r', private: true, fork: false, createdThisYear: true, oldest: null, commits: [stranger] }],
		isUser: () => false,
		skipped: []
	});
	expect(deck.totals.commits).toBe(0);
	expect(deck.per_month).toHaveLength(12);
	expect([deck.streak, deck.busiest_day, deck.first_commit, deck.fun.biggest_commit, deck.fun.funniest]).toEqual([null, null, null, null, null]);
	expect(deck.excluded.other_author_commits).toEqual({ r: 1 });
});

test('aggregate finds the shortest message and the biggest net deletion', () => {
	let n = 0;
	const mk = (subject: string, add: number, rem: number, extra: Partial<RawCommit> = {}): RawCommit => ({
		sha: String(++n).padStart(40, '0'),
		name: 'Me',
		email: 'me@x.dev',
		iso: `2026-03-${String(n).padStart(2, '0')}T10:00:00+00:00`,
		parents: ['p'],
		subject,
		coauthors: [],
		files: [{ path: `f${n}.ts`, add, rem, binary: false }],
		...extra
	});
	const pub = [mk('add the parser', 400, 10), mk('ok', 1, 1), mk('drop old api', 5, 300), mk('trim', 0, 40)];
	const priv = [mk('x', 1, 0), mk('remove vendored lib', 0, 900), mk("Merge branch 'a'", 0, 5000, { parents: ['p', 'q'] })];
	const deck = aggregate({
		year: 2026,
		generated: '2026-11-26T00:00:00.000Z',
		throughAt: '2026-11-26T00:00:00.000Z',
		repos: [
			{ repo: 'pub', private: false, fork: false, createdThisYear: false, oldest: null, commits: pub },
			{ repo: 'priv', private: true, fork: false, createdThisYear: false, oldest: null, commits: priv }
		],
		isUser: () => true,
		skipped: []
	});
	// Merges never count, and a 40 line trim is below the cleanup floor.
	expect(deck.fun.cleanup).toMatchObject({ repo: 'priv', subject: 'remove vendored lib', lines: 900 });
	expect(deck.fun.shortest).toMatchObject({ repo: 'priv', subject: 'x' });
	expect(deck.fun.shortest_public).toMatchObject({ repo: 'pub', subject: 'ok' });
});
