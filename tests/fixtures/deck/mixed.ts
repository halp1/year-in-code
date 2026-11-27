/**
 * A small deck with two public and two private repos. Every private name,
 * subject and path contains "SECRET" so a leak is easy to spot.
 */
import { SCHEMA_VERSION, type Brief, type DeckData } from '../../../src/lib/deck/types.ts';

export const PRIVATE_STRINGS = [
	'SECRET-alpha',
	'SECRET-beta',
	'SECRET-gamma-only-others',
	'SECRET-skipped',
	'fix SECRET token leak',
	'idk SECRET feelings',
	'Revert "SECRET rollback"',
	'SECRET rollback',
	'src/SECRET/keys.ts',
	'SECRET late subject',
	'SECRET biggest subject',
	'deadbeefSECRET',
	'secret.person@example.com',
	'Jane Doe <jane@example.com>'
];

const b = (repo: string, priv: boolean, date: string, time: string, subject: string): Brief => ({
	repo,
	private: priv,
	date,
	time,
	subject
});

export function mixedDeck(): DeckData {
	const per_day: Record<string, number> = {
		'2026-01-05': 3,
		'2026-03-10': 4,
		'2026-03-11': 6,
		'2026-03-12': 2,
		'2026-06-01': 9,
		'2026-11-20': 6
	};
	return {
		schema_version: SCHEMA_VERSION,
		year: 2026,
		generated: '2026-11-26T12:00:00.000Z',
		through_at: '2026-11-26T12:00:00.000Z',
		identities: ['Jane Doe <jane@example.com>', 'Jane <secret.person@example.com>'],
		totals: {
			commits: 30,
			repos: 4,
			active_days: 6,
			add: 5000,
			rem: 1200,
			code_add: 3000,
			code_rem: 800,
			files_touched: 80,
			merges: 1,
			weekend: 4,
			late_night: 3,
			coauthored: 2,
			repos_born: ['SECRET-alpha', 'web']
		},
		per_day,
		per_day_repos: {
			'2026-01-05': [['SECRET-alpha', 3]],
			'2026-03-10': [['web', 4]],
			'2026-03-11': [['SECRET-beta', 4], ['web', 2]],
			'2026-03-12': [['cli', 2]],
			'2026-06-01': [['SECRET-alpha', 5], ['web', 4]],
			'2026-11-20': [['web', 6]]
		},
		per_month: [3, 0, 12, 0, 0, 9, 0, 0, 0, 0, 6, 0],
		hours: Array.from({ length: 24 }, (_, h) => (h === 21 ? 6 : h === 1 ? 3 : h % 3 === 0 ? 2 : 0)),
		weekdays: [5, 4, 6, 7, 3, 2, 2],
		repos: [
			{ repo: 'SECRET-alpha', private: true, commits: 12, add: 2000, rem: 300, first: '2026-01-05', last: '2026-06-01', days: { '2026-01-05': 3, '2026-06-01': 5 }, top_lang: 'Rust' },
			{ repo: 'web', private: false, commits: 10, add: 2000, rem: 600, first: '2026-03-10', last: '2026-11-20', days: { '2026-03-10': 4, '2026-03-11': 2 }, top_lang: 'TypeScript' },
			{ repo: 'SECRET-beta', private: true, commits: 6, add: 800, rem: 200, first: '2026-03-11', last: '2026-03-11', days: { '2026-03-11': 4 }, top_lang: 'Go' },
			{ repo: 'cli', private: false, commits: 2, add: 200, rem: 100, first: '2026-03-12', last: '2026-03-12', days: { '2026-03-12': 2 }, top_lang: 'Python' }
		],
		languages: [
			{ lang: 'Rust', touches: 40, lines: 2000 },
			{ lang: 'TypeScript', touches: 30, lines: 1800 },
			{ lang: 'Markdown', touches: 5, lines: 100 }
		],
		types: { feat: 8, fix: 6, freeform: 16 },
		type_sequence: [],
		messages: {
			openers: [['fix', 14, 6], ['SECRETverb', 9, 0], ['add', 7, 4]],
			counted: 30,
			counted_public: 10,
			median_words: 5
		},
		conventional_by_month: Array.from({ length: 12 }, (_, i) => ({
			month: i + 1,
			total: per_month_total(i),
			conventional: i >= 5 ? per_month_total(i) : 0
		})),
		streak: { days: 3, start: '2026-03-10', end: '2026-03-12' },
		busiest_day: {
			date: '2026-06-01',
			commits: 9,
			tied_with: [],
			repos: [['SECRET-alpha', 5], ['web', 4]],
			first: '09:00',
			last: '23:10',
			add: 900,
			rem: 100,
			times: [540, 600, 700, 800, 900, 1000, 1100, 1300, 1390],
			samples: [
				{ repo: 'SECRET-alpha', private: true, time: '09:00', subject: 'fix SECRET token leak' },
				{ repo: 'web', private: false, time: '10:00', subject: 'feat: public thing' }
			]
		},
		top_files: [
			{ repo: 'SECRET-alpha', private: true, path: 'src/SECRET/keys.ts', commits: 9, churn: 400 },
			{ repo: 'web', private: false, path: 'src/app.ts', commits: 5, churn: 200 }
		],
		first_commit: b('SECRET-alpha', true, '2026-01-05', '10:00', 'fix SECRET token leak'),
		last_commit: b('web', false, '2026-11-20', '18:00', 'feat: ship it'),
		late_night: {
			count: 3,
			by_hour: [0, 3, 0, 0, 0],
			latest: b('SECRET-beta', true, '2026-03-11', '01:50', 'SECRET late subject'),
			samples: [
				b('web', false, '2026-03-10', '01:10', 'fix: late public'),
				b('SECRET-beta', true, '2026-03-11', '01:50', 'SECRET late subject')
			]
		},
		fun: {
			biggest_commit: { repo: 'SECRET-alpha', private: true, sha: 'deadbeefSECRET', date: '2026-01-05', subject: 'SECRET biggest subject', lines: 1800, files: 4 },
			reverts: [
				{
					...b('SECRET-beta', true, '2026-03-11', '12:00', 'Revert "SECRET rollback"'),
					reverted: 'SECRET rollback',
					original: b('SECRET-beta', true, '2026-03-11', '11:00', 'SECRET rollback')
				}
			],
			most_reverted: ['SECRET rollback', 1],
			feelings: [
				{ ...b('SECRET-alpha', true, '2026-06-01', '09:30', 'idk SECRET feelings'), hits: 2 },
				{ ...b('web', false, '2026-03-10', '15:00', 'oops i think this works'), hits: 2 }
			],
			no_clue_count: 1,
			funniest: { ...b('SECRET-alpha', true, '2026-06-01', '09:30', 'idk SECRET feelings'), hits: 2 },
			top_words: ['secret', 'token'],
			shortest: b('SECRET-beta', true, '2026-03-11', '13:00', 'SECRETx'),
			shortest_public: b('web', false, '2026-11-20', '17:00', 'wip'),
			cleanup: { repo: 'SECRET-alpha', private: true, sha: 'cafeSECRET', date: '2026-06-01', subject: 'drop SECRET module', lines: 900, files: 6 }
		},
		excluded: {
			duplicate_commits: 2,
			other_author_commits: { 'SECRET-alpha': 4, web: 7, 'SECRET-gamma-only-others': 3 }
		},
		skipped: [
			{ repo: 'SECRET-skipped', private: true, reason: 'too large' },
			{ repo: 'public-skipped', private: false, reason: 'clone failed' }
		]
	};

	function per_month_total(i: number) {
		return [3, 0, 12, 0, 0, 9, 0, 0, 0, 0, 6, 0][i];
	}
}
