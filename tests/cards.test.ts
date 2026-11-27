import { describe, expect, test } from 'vitest';
import { funFacts, messageStory, selectCards, typeMonths, type CardId } from '../src/lib/deck/cards.ts';
import type { DeckData } from '../src/lib/deck/types.ts';
import { mixedDeck } from './fixtures/deck/mixed.ts';

const FULL: CardId[] = [
	'cover',
	'totals',
	'heatmap',
	'repos',
	'eras',
	'clock',
	'latenight',
	'languages',
	'types',
	'streak',
	'busiest',
	'facts',
	'bookends',
	'closing'
];

const without = (...ids: CardId[]) => FULL.filter((id) => !ids.includes(id));

describe('selectCards', () => {
	test.each<[string, (d: DeckData) => void, CardId[]]>([
		['a full deck shows all 14 cards', () => {}, FULL],
		['zero commits shows only the empty state', (d) => (d.totals.commits = 0), ['empty']],
		['one repo drops eras', (d) => (d.repos = d.repos.slice(0, 1)), without('eras')],
		['no late commits drops after midnight', (d) => (d.late_night.count = 0), without('latenight')],
		['a one day streak drops the streak', (d) => (d.streak = { days: 1, start: '2026-03-10', end: '2026-03-10' }), without('streak')],
		['a null streak drops the streak', (d) => (d.streak = null), without('streak')],
		['fewer than 10 commits drops commit types', (d) => (d.totals.commits = 9), without('types')],
		['no code languages drops languages', (d) => (d.languages = [{ lang: 'Markdown', touches: 3, lines: 9 }]), without('languages')],
		['no busiest day drops it', (d) => (d.busiest_day = null), without('busiest')],
		['missing bookends drop the card', (d) => (d.first_commit = null), without('bookends')],
		[
			'no fun data drops the facts card',
			(d) => {
				d.fun = { ...d.fun, biggest_commit: null, reverts: [], most_reverted: null, feelings: [], no_clue_count: 0, funniest: null, shortest: null, cleanup: null };
				d.top_files = [];
			},
			without('facts')
		]
	])('%s', (_, mutate, expected) => {
		const d = mixedDeck();
		mutate(d);
		expect(selectCards(d)).toEqual(expected);
	});
});

describe('typeMonths', () => {
	test.each<[string, [number, number][], { from: number; to: number; total: number } | null]>([
		['started partway through the year', [[5, 0], [4, 0], [6, 3], [8, 8]], { from: 1, to: 2, total: 9 }],
		['conventional from the first month', [[5, 2], [4, 4]], null],
		['never conventional', [[5, 0], [4, 0]], null]
	])('%s', (_, months, before) => {
		const d = mixedDeck();
		d.conventional_by_month = months.map(([total, conventional], i) => ({ month: i + 1, total, conventional }));
		expect(typeMonths(d).before).toEqual(before);
	});
});

describe('messageStory', () => {
	const conv = (latest: [number, number]) => (d: DeckData) => {
		d.conventional_by_month = d.conventional_by_month.map((m) => ({ ...m, conventional: 0 }));
		d.conventional_by_month[10] = { month: 11, total: latest[0], conventional: latest[1] };
	};
	test.each<[string, (d: DeckData) => void, string | null]>([
		['mostly conventional lately keeps the prefix chart', conv([6, 5]), 'conventional'],
		['never conventional tells the opening words', conv([6, 0]), 'openers'],
		['a little conventional still tells the opening words', conv([6, 1]), 'openers'],
		['too few messages with no prefixes drops the card', (d) => (conv([6, 0])(d), (d.messages!.counted = 4)), null],
		['older decks without opener data fall back to the prefix chart', (d) => delete d.messages, 'conventional'],
		['older decks with no prefixes drop the card', (d) => (conv([6, 0])(d), delete d.messages), null],
		['fewer than 10 commits drops the card', (d) => (d.totals.commits = 9), null]
	])('%s', (_, mutate, kind) => {
		const d = mixedDeck();
		mutate(d);
		expect(messageStory(d)?.kind ?? null).toBe(kind);
		expect(selectCards(d).includes('types')).toBe(kind !== null);
	});
});

describe('funFacts', () => {
	const kinds = (d: DeckData) => funFacts(d).map((f) => f.kind);
	const ordinary = (d: DeckData) => {
		d.fun = { ...d.fun, reverts: [], most_reverted: null, feelings: [], no_clue_count: 0, funniest: null };
	};
	test.each<[string, (d: DeckData) => void, string[]]>([
		['a history full of confessions and reverts leads with them', () => {}, ['biggest', 'revert', 'file', 'cleanup']],
		['one or two confessions are not a habit', (d) => ((d.fun.no_clue_count = 2), (d.fun.feelings = d.fun.feelings.slice(0, 2))), ['biggest', 'revert', 'file', 'cleanup']],
		['three confessions are', (d) => (d.fun.no_clue_count = 3), ['biggest', 'revert', 'feelings', 'file']],
		['an ordinary history still gets four facts', ordinary, ['biggest', 'file', 'cleanup', 'shortest']],
		['the biggest commit is not repeated as the cleanup', (d) => (ordinary(d), (d.fun.cleanup = { ...d.fun.biggest_commit! })), ['biggest', 'file', 'shortest']],
		['older decks without the new fields keep working', (d) => (ordinary(d), delete d.fun.cleanup, delete d.fun.shortest), ['biggest', 'file']]
	])('%s', (_, mutate, want) => {
		const d = mixedDeck();
		mutate(d);
		expect(kinds(d)).toEqual(want);
	});
});
