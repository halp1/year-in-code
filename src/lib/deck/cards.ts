import type { BiggestCommit, Brief, DeckData, DeckRepo, Feeling, Revert, TopFile } from './types.ts';

export type CardId =
	| 'cover'
	| 'totals'
	| 'heatmap'
	| 'repos'
	| 'eras'
	| 'clock'
	| 'latenight'
	| 'languages'
	| 'types'
	| 'streak'
	| 'busiest'
	| 'facts'
	| 'bookends'
	| 'closing'
	| 'empty';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_MS = 86_400_000;

export const fmt = (n: number) => Number(n).toLocaleString('en-US');
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const plural = (n: number, word: string, many = `${word}s`) => `${fmt(n)} ${n === 1 ? word : many}`;
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const max = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), 0);

export const utc = (iso: string) => {
	const [y, m, d] = iso.split('-').map(Number);
	return Date.UTC(y, m - 1, d);
};
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
export const dshort = (iso: string) => {
	const [, m, d] = iso.split('-');
	return `${MONTHS[+m - 1]} ${+d}`;
};
export const hour12 = (h: number) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
export const minutesOf = (t: string) => {
	const [h, m] = t.split(':').map(Number);
	return h * 60 + m;
};
export const clock12 = (t: string) => {
	const [h, m] = t.split(':').map(Number);
	return `${h % 12 || 12}:${pad2(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
/** "a", "a and b", "a, b and c" */
export const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The last calendar day the deck covers: the sync date, clamped to the deck year. */
export function throughDay(d: DeckData): string {
	const start = `${d.year}-01-01`;
	const end = `${d.year}-12-31`;
	const day = [d.through_at?.slice(0, 10) ?? '', d.last_commit?.date ?? ''].sort().at(-1) || end;
	return day > end ? end : day < start ? start : day;
}

/** Position of a date within the year, 0 to 100. */
export function yearPercent(year: number, iso: string): number {
	const start = Date.UTC(year, 0, 1);
	const end = Date.UTC(year + 1, 0, 1);
	return ((utc(iso) - start) / (end - start)) * 100;
}

const NOT_CODE = new Set(['Other', 'Lockfile', 'Markdown', 'JSON', 'YAML', 'TOML', 'SVG', 'Build', 'KiCad', 'Typst', 'LaTeX']);

export function codeLanguages(d: DeckData) {
	return d.languages.filter((l) => !NOT_CODE.has(l.lang) && l.touches > 0);
}

/** Repos for the eras chart, oldest first, and how many were left off. */
export function eraRows(d: DeckData, limit = 24): { rows: DeckRepo[]; left: number } {
	let rows = d.repos.filter((r) => r.commits >= 5);
	if (rows.length < 2) rows = [...d.repos];
	rows = [...rows]
		.sort((a, b) => b.commits - a.commits)
		.slice(0, limit)
		.sort((a, b) => a.first.localeCompare(b.first) || b.commits - a.commits);
	return { rows, left: d.repos.length - rows.length };
}

export interface TypeMonths {
	months: DeckData['conventional_by_month'];
	last: DeckData['conventional_by_month'][number] | null;
	/** Set only when conventional commits started partway through the year. */
	before: { from: number; to: number; total: number } | null;
}

export function typeMonths(d: DeckData): TypeMonths {
	const lastMonth = +throughDay(d).slice(5, 7);
	const months = d.conventional_by_month.filter((m) => m.month <= lastMonth).sort((a, b) => a.month - b.month);
	const last = months.filter((m) => m.total > 0).at(-1) ?? null;
	const firstConv = months.findIndex((m) => m.conventional > 0);
	const prior = firstConv > 0 ? months.slice(0, firstConv).filter((m) => m.total > 0) : [];
	const before = prior.length
		? { from: prior[0].month, to: months[firstConv - 1].month, total: sum(prior.map((m) => m.total)) }
		: null;
	return { months, last, before };
}

/**
 * Which story the commit messages card tells. `conventional` when a real
 * share of the latest month uses feat/fix prefixes, `openers` for everyone
 * else (the words messages start with), null when neither has enough data.
 */
export type MessageStory =
	| { kind: 'conventional' }
	| { kind: 'openers'; openers: { word: string; n: number }[]; counted: number; median: number };

const MIN_OPENER_COMMITS = 10;

export function messageStory(d: DeckData): MessageStory | null {
	if (d.totals.commits < 10) return null;
	const tm = typeMonths(d);
	const convTotal = sum(tm.months.map((m) => m.conventional));
	const conventional = tm.last !== null && convTotal > 0 && pct(tm.last.conventional, tm.last.total) >= 60;
	const m = d.messages;
	if (!m || conventional) return tm.last && convTotal > 0 ? { kind: 'conventional' } : null;
	const openers = m.openers.filter(([, n]) => n > 0).map(([word, n]) => ({ word, n }));
	if (m.counted < MIN_OPENER_COMMITS || openers.length < 2) return tm.last && convTotal > 0 ? { kind: 'conventional' } : null;
	return { kind: 'openers', openers, counted: m.counted, median: m.median_words };
}

export const TYPE_ORDER = ['feat', 'fix', 'docs', 'chore', 'test', 'build', 'style', 'refactor', 'ci', 'perf', 'revert', 'merge'];

export function typeCounts(d: DeckData): [string, number][] {
	const rank = (t: string) => (t === 'freeform' ? 99 : TYPE_ORDER.includes(t) ? TYPE_ORDER.indexOf(t) : 50);
	return Object.entries(d.types)
		.filter(([, n]) => n > 0)
		.sort(([a, x], [b, y]) => rank(a) - rank(b) || y - x || a.localeCompare(b));
}

/** Commits per day across the streak, in order. */
export function streakDays(d: DeckData): number[] {
	if (!d.streak) return [];
	const out: number[] = [];
	for (let t = utc(d.streak.start); t <= utc(d.streak.end); t += DAY_MS) out.push(d.per_day[isoDay(t)] ?? 0);
	return out;
}

export type Fact =
	| { kind: 'biggest'; commit: BiggestCommit }
	| { kind: 'cleanup'; commit: BiggestCommit }
	| { kind: 'revert'; revert: Revert; minutes: number | null; count: number }
	| { kind: 'feelings'; count: number; noClue: boolean; best: Feeling | null }
	| { kind: 'shortest'; commit: Brief }
	| { kind: 'file'; file: TopFile };

/** Confessions in commit messages are a personal habit, so they only count once there are a few. */
const MIN_CONFESSIONS = 3;
const MAX_FACTS = 4;

/**
 * Up to four facts, in priority order. Personal ones (reverts, confessions)
 * come first when the data has them, and facts every history has (the most
 * edited file, the biggest cleanup, the shortest message) fill the rest.
 */
export function funFacts(d: DeckData): Fact[] {
	const f = d.fun;
	const facts: Fact[] = [];
	if (f.biggest_commit && f.biggest_commit.lines > 0) facts.push({ kind: 'biggest', commit: f.biggest_commit });

	const revert = f.reverts.find((r) => r.reverted === f.most_reverted?.[0]) ?? f.reverts.at(-1);
	if (revert) {
		let minutes: number | null = null;
		if (revert.original) {
			const gap =
				(utc(revert.date) - utc(revert.original.date)) / 60_000 + minutesOf(revert.time) - minutesOf(revert.original.time);
			minutes = gap >= 0 ? Math.round(gap) : null;
		}
		facts.push({ kind: 'revert', revert, minutes, count: f.reverts.length });
	}

	const best = f.funniest?.subject ? f.funniest : null;
	if (f.no_clue_count >= MIN_CONFESSIONS) facts.push({ kind: 'feelings', count: f.no_clue_count, noClue: true, best });
	else if (best && f.feelings.length >= MIN_CONFESSIONS) facts.push({ kind: 'feelings', count: f.feelings.length, noClue: false, best });

	const file = d.top_files[0];
	if (file?.path && file.commits > 1) facts.push({ kind: 'file', file });

	const big = f.biggest_commit;
	const cleanup = f.cleanup;
	if (cleanup && !(big && big.sha && big.sha === cleanup.sha && big.date === cleanup.date)) facts.push({ kind: 'cleanup', commit: cleanup });

	const shortest = f.shortest?.subject ? f.shortest : null;
	if (shortest) facts.push({ kind: 'shortest', commit: shortest });

	if (facts.length < MAX_FACTS && file?.path && file.commits <= 1) facts.push({ kind: 'file', file });
	return facts.slice(0, MAX_FACTS);
}

/** A duration in minutes as a figure and unit, e.g. [2, "min"], [5, "hr"], [3, "days"]. */
export function duration(minutes: number): [number, string] {
	if (minutes < 120) return [minutes, 'min'];
	if (minutes < 48 * 60) return [Math.round(minutes / 60), 'hr'];
	const days = Math.round(minutes / 1440);
	return [days, days === 1 ? 'day' : 'days'];
}

/** The ordered cards this deck can show. Every card listed here renders without missing data. */
export function selectCards(d: DeckData): CardId[] {
	if (d.totals.commits === 0) return ['empty'];
	const ids: CardId[] = ['cover', 'totals', 'heatmap'];
	if (d.repos.length >= 1) ids.push('repos');
	if (d.repos.length >= 2) ids.push('eras');
	ids.push('clock');
	if (d.late_night.count >= 1) ids.push('latenight');
	if (codeLanguages(d).length) ids.push('languages');
	if (messageStory(d)) ids.push('types');
	if ((d.streak?.days ?? 0) >= 2) ids.push('streak');
	if (d.busiest_day?.repos.length) ids.push('busiest');
	if (funFacts(d).length) ids.push('facts');
	if (d.first_commit && d.last_commit) ids.push('bookends');
	ids.push('closing');
	return ids;
}

const THEMES: Record<CardId, string> = {
	cover: 'ink cover',
	totals: 'paper',
	heatmap: 'ink',
	repos: 'ink2',
	eras: 'paper',
	clock: 'ink',
	latenight: 'red',
	languages: 'paper',
	types: 'ink2',
	streak: 'green',
	busiest: 'ink',
	facts: 'paper',
	bookends: 'ink2',
	closing: 'ink closing',
	empty: 'ink cover'
};

const LABELS: Record<CardId, string> = {
	cover: '',
	totals: 'commits',
	heatmap: 'every day',
	repos: 'repos',
	eras: 'eras',
	clock: 'hours',
	latenight: 'after midnight',
	languages: 'languages',
	types: 'messages',
	streak: 'streak',
	busiest: 'busiest day',
	facts: 'the log remembers',
	bookends: 'first and last',
	closing: 'fin',
	empty: 'nothing yet'
};

export const cardTheme = (id: CardId) => THEMES[id];
export const isLightTheme = (id: CardId) => /paper|green|red/.test(THEMES[id]);
export const cardLabel = (id: CardId, year: number) => (id === 'cover' ? `-${year - 1} +${year}` : LABELS[id]);
