/**
 * Builds DeckData from raw commits across repos. Pure, ported from collect.py.
 * Day, hour and weekday buckets use the author's own wall clock.
 */
import {
	SCHEMA_VERSION,
	type Brief,
	type BiggestCommit,
	type BusiestDay,
	type DeckData,
	type DeckRepo,
	type Feeling,
	type Messages,
	type RepoCount,
	type Revert,
	type SkippedRepo,
	type TopFile
} from '../../deck/types.ts';
import { CODE_LANGS, commitType, CONVENTIONAL, feelingHits, KNOWN_TYPES, langOf, isGenerated, NO_CLUE, opener } from './classify.ts';
import { wallClock, type RawCommit, type WallClock } from './parse.ts';

export interface RepoHistory {
	repo: string;
	private: boolean;
	fork: boolean;
	/** GitHub `created_at` falls in the deck year. */
	createdThisYear: boolean;
	/** Oldest commit fetched, which includes one generation before the shallow cutoff. */
	oldest: { iso: string; email: string } | null;
	/** Every commit `git log` returned, any author. */
	commits: RawCommit[];
}

export interface AggregateInput {
	year: number;
	generated: string;
	throughAt: string;
	repos: RepoHistory[];
	isUser: (email: string) => boolean;
	skipped: SkippedRepo[];
}

interface Commit extends RawCommit, WallClock {
	repo: string;
	private: boolean;
	at: number;
	merge: boolean;
}

const MIN_CLEANUP_LINES = 50;
const LESSER_LANGS = new Set(['Other', 'Lockfile', 'Markdown', 'JSON']);
const STOPWORDS = new Set([
	'the', 'a', 'and', 'to', 'of', 'in', 'for', 'on', 'with', 'add', 'from', 'so', 'it', 'is', 'at', 'as', 'an', 'by', 'when', 'into'
]);

/** Counter that iterates most common first, ties in first-seen order like Python's `most_common`. */
class Counter<K> extends Map<K, number> {
	add(key: K, n = 1): void {
		this.set(key, (this.get(key) ?? 0) + n);
	}
	mostCommon(limit?: number): [K, number][] {
		const sorted = [...this].sort((a, b) => b[1] - a[1]);
		return limit === undefined ? sorted : sorted.slice(0, limit);
	}
}

function brief(c: Commit): Brief {
	return { repo: c.repo, private: c.private, date: c.date, time: c.time, subject: c.subject };
}

function dayNumber(date: string): number {
	return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
}

/** Longest run of consecutive days. A tie keeps the earlier run. */
export function longestStreak(dates: string[]): { days: number; start: string; end: string } | null {
	let best: { days: number; start: string; end: string } | null = null;
	let start = '';
	let prev = Number.NaN;
	for (const d of [...new Set(dates)].sort()) {
		const n = dayNumber(d);
		if (n - prev !== 1) start = d;
		prev = n;
		const days = n - dayNumber(start) + 1;
		if (!best || days > best.days) best = { days, start, end: d };
	}
	return best;
}

/** Global dedupe by SHA (forks), then per repo by author time and subject (rebases, cherry-picks). */
function selectCommits(input: AggregateInput) {
	const commits: Commit[] = [];
	const other = new Map<string, number>();
	const seenSha = new Set<string>();
	const seenKey = new Set<string>();
	let dupes = 0;
	const ordered = [...input.repos].sort((a, b) => Number(a.fork) - Number(b.fork));
	for (const r of ordered) {
		for (const raw of r.commits) {
			const wall = wallClock(raw.iso);
			if (wall.year !== input.year) continue;
			const mine = input.isUser(raw.email);
			if (seenSha.has(raw.sha)) {
				if (mine) dupes++;
				continue;
			}
			seenSha.add(raw.sha);
			if (!mine) {
				other.set(r.repo, (other.get(r.repo) ?? 0) + 1);
				continue;
			}
			const key = `${r.repo}\0${raw.iso}\0${raw.subject}`;
			if (seenKey.has(key)) {
				dupes++;
				continue;
			}
			seenKey.add(key);
			commits.push({
				...raw,
				...wall,
				repo: r.repo,
				private: r.private,
				at: Date.parse(raw.iso),
				merge: raw.parents.length > 1
			});
		}
	}
	commits.sort((a, b) => a.at - b.at);
	const otherSorted = Object.fromEntries([...other].sort((a, b) => b[1] - a[1]));
	return { commits, dupes, other: otherSorted };
}

/**
 * Repos created this year whose oldest commit is the user's and from this year.
 * Shallow clones cannot see real roots, so GitHub's `created_at` gates it.
 */
function reposBorn(input: AggregateInput, withCommits: Set<string>): string[] {
	return input.repos
		.filter(
			(r) =>
				!r.fork &&
				r.createdThisYear &&
				withCommits.has(r.repo) &&
				r.oldest !== null &&
				wallClock(r.oldest.iso).year === input.year &&
				input.isUser(r.oldest.email)
		)
		.map((r) => r.repo);
}

export function aggregate(input: AggregateInput): DeckData {
	const { commits, dupes, other } = selectCommits(input);

	const perDay = new Counter<string>();
	const perDayRepos = new Map<string, Counter<string>>();
	const hours = Array<number>(24).fill(0);
	const weekdays = Array<number>(7).fill(0);
	for (const c of commits) {
		perDay.add(c.date);
		let day = perDayRepos.get(c.date);
		if (!day) perDayRepos.set(c.date, (day = new Counter()));
		day.add(c.repo);
		hours[c.hour]++;
		weekdays[c.weekday]++;
	}

	interface RepoStat {
		repo: string;
		private: boolean;
		commits: number;
		add: number;
		rem: number;
		first: string;
		last: string;
		days: Counter<string>;
		langs: Counter<string>;
	}
	const repoStats = new Map<string, RepoStat>();
	let totalAdd = 0;
	let totalRem = 0;
	let codeAdd = 0;
	let codeRem = 0;
	const langTouches = new Counter<string>();
	const langLines = new Counter<string>();
	const fileTouches = new Counter<string>();
	const fileChurn = new Counter<string>();
	const fileMeta = new Map<string, { repo: string; private: boolean; path: string }>();
	let biggest: DeckData['fun']['biggest_commit'] = null;
	let cleanup: BiggestCommit | null = null;

	for (const c of commits) {
		let r = repoStats.get(c.repo);
		if (!r) {
			r = { repo: c.repo, private: c.private, commits: 0, add: 0, rem: 0, first: c.date, last: c.date, days: new Counter(), langs: new Counter() };
			repoStats.set(c.repo, r);
		}
		r.commits++;
		r.last = c.date;
		r.days.add(c.date);
		let size = 0;
		let added = 0;
		let removed = 0;
		for (const f of c.files) {
			added += f.add;
			removed += f.rem;
			const lang = langOf(f.path);
			const lines = f.add + f.rem;
			r.add += f.add;
			r.rem += f.rem;
			r.langs.add(lang);
			totalAdd += f.add;
			totalRem += f.rem;
			size += lines;
			const generated = isGenerated(f.path);
			if (!generated) {
				langTouches.add(lang);
				langLines.add(lang, lines);
				if (CODE_LANGS.has(lang)) {
					codeAdd += f.add;
					codeRem += f.rem;
				}
			}
			if (lang !== 'Lockfile') {
				const key = `${c.repo}\0${f.path}`;
				if (!fileMeta.has(key)) fileMeta.set(key, { repo: c.repo, private: c.private, path: f.path });
				fileTouches.add(key);
				fileChurn.add(key, lines);
			}
		}
		if (!biggest || size > biggest.lines) {
			biggest = { repo: c.repo, private: c.private, sha: c.sha.slice(0, 8), date: c.date, subject: c.subject, lines: size, files: c.files.length };
		}
		if (!c.merge && removed > added && removed >= MIN_CLEANUP_LINES && (!cleanup || removed > cleanup.lines)) {
			cleanup = { repo: c.repo, private: c.private, sha: c.sha.slice(0, 8), date: c.date, subject: c.subject, lines: removed, files: c.files.length };
		}
	}

	const types = new Counter<string>();
	const typeByMonth = new Map<number, Counter<string>>();
	const typeSequence: string[] = [];
	for (const c of commits) {
		const t = commitType(c.subject, c.merge);
		types.add(t);
		typeSequence.push(t);
		let m = typeByMonth.get(c.month);
		if (!m) typeByMonth.set(c.month, (m = new Counter()));
		m.add(t);
	}
	const conventionalByMonth = Array.from({ length: 12 }, (_, i) => {
		const row = typeByMonth.get(i + 1) ?? new Counter<string>();
		let total = 0;
		let conventional = 0;
		for (const [k, v] of row) {
			total += v;
			if (KNOWN_TYPES.has(k)) conventional += v;
		}
		return { month: i + 1, total, conventional };
	});

	const messages = messageStats(commits);

	const late = commits.filter((c) => c.hour < 5);
	let latest: Commit | null = null;
	for (const c of late) if (!latest || c.hour * 60 + c.minute > latest.hour * 60 + latest.minute) latest = c;

	const reverts: Revert[] = [];
	for (const c of commits) {
		const m = /^Revert "(.*)"$/.exec(c.subject);
		if (!m) continue;
		const orig = commits.find((o) => o.repo === c.repo && o.subject === m[1]);
		reverts.push({ ...brief(c), reverted: m[1], original: orig ? brief(orig) : null });
	}
	const revertCounts = new Counter<string>();
	for (const r of reverts) revertCounts.add(r.reverted);
	const mostReverted = revertCounts.mostCommon(1)[0] ?? null;

	const feelings: Feeling[] = commits
		.filter((c) => !c.merge && !CONVENTIONAL.test(c.subject))
		.map((c) => ({ ...brief(c), hits: feelingHits(c.subject) }))
		.filter((f) => f.hits > 0);
	let funniest: Feeling | null = null;
	for (const f of feelings) if (!funniest || f.hits >= funniest.hits) funniest = f;

	const words = new Counter<string>();
	for (const c of commits) for (const w of c.subject.toLowerCase().match(/[a-z']+/g) ?? []) words.add(w);
	const topWords = words
		.mostCommon(60)
		.map(([w]) => w)
		.filter((w) => !STOPWORDS.has(w))
		.slice(0, 12);

	const perDaySorted = [...perDay].sort((a, b) => (a[0] < b[0] ? -1 : 1));
	const repos: DeckRepo[] = [...repoStats.values()]
		.sort((a, b) => b.commits - a.commits)
		.map((r) => {
			const langs = r.langs.mostCommon();
			return {
				repo: r.repo,
				private: r.private,
				commits: r.commits,
				add: r.add,
				rem: r.rem,
				first: r.first,
				last: r.last,
				days: Object.fromEntries([...r.days].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
				top_lang: langs.find(([l]) => !LESSER_LANGS.has(l))?.[0] ?? langs[0]?.[0] ?? 'Other'
			};
		});
	const topFiles: TopFile[] = fileTouches.mostCommon(12).map(([key, n]) => ({ ...fileMeta.get(key)!, commits: n, churn: fileChurn.get(key)! }));

	return {
		schema_version: SCHEMA_VERSION,
		year: input.year,
		generated: input.generated,
		through_at: input.throughAt,
		identities: [...new Set(commits.map((c) => `${c.name} <${c.email}>`))].sort(),
		totals: {
			commits: commits.length,
			repos: repoStats.size,
			active_days: perDay.size,
			add: totalAdd,
			rem: totalRem,
			code_add: codeAdd,
			code_rem: codeRem,
			files_touched: fileTouches.size,
			merges: types.get('merge') ?? 0,
			weekend: weekdays[5] + weekdays[6],
			late_night: late.length,
			coauthored: commits.filter((c) => c.coauthors.length > 0).length,
			repos_born: reposBorn(input, new Set(repoStats.keys()))
		},
		per_day: Object.fromEntries(perDaySorted),
		per_day_repos: Object.fromEntries(perDaySorted.map(([d]) => [d, perDayRepos.get(d)!.mostCommon() as RepoCount[]])),
		per_month: Array.from({ length: 12 }, (_, i) => commits.filter((c) => c.month === i + 1).length),
		hours,
		weekdays,
		repos,
		languages: langTouches.mostCommon().map(([lang, touches]) => ({ lang, touches, lines: langLines.get(lang) ?? 0 })),
		types: Object.fromEntries(types.mostCommon()),
		type_sequence: typeSequence,
		conventional_by_month: conventionalByMonth,
		messages,
		streak: longestStreak(commits.map((c) => c.date)),
		busiest_day: busiestDay(commits, perDay, perDayRepos),
		top_files: topFiles,
		first_commit: commits.length ? brief(commits[0]) : null,
		last_commit: commits.length ? brief(commits[commits.length - 1]) : null,
		late_night: {
			count: late.length,
			by_hour: [0, 1, 2, 3, 4].map((h) => late.filter((c) => c.hour === h).length),
			latest: latest ? brief(latest) : null,
			samples: late.slice(-6).map(brief)
		},
		fun: {
			biggest_commit: biggest,
			reverts,
			most_reverted: mostReverted,
			feelings,
			no_clue_count: commits.filter((c) => NO_CLUE.test(c.subject)).length,
			funniest,
			top_words: topWords,
			shortest: shortestMessage(commits),
			shortest_public: shortestMessage(commits.filter((c) => !c.private)),
			cleanup
		},
		excluded: { duplicate_commits: dupes, other_author_commits: other },
		skipped: input.skipped
	};
}

function shortestMessage(commits: Commit[]): Brief | null {
	let best: Commit | null = null;
	for (const c of commits) {
		const subject = c.subject.trim();
		if (c.merge || !subject || subject.startsWith('Revert ')) continue;
		if (!best || subject.length <= best.subject.trim().length) best = c;
	}
	return best && { ...brief(best), subject: best.subject.trim() };
}

function messageStats(commits: Commit[]): Messages {
	const all = new Counter<string>();
	const pub = new Counter<string>();
	let counted = 0;
	let countedPublic = 0;
	const lengths: number[] = [];
	for (const c of commits) {
		if (c.merge) continue;
		lengths.push(c.subject.trim().split(/\s+/).filter(Boolean).length);
		const word = opener(c.subject, false);
		if (!word) continue;
		all.add(word);
		counted++;
		if (!c.private) {
			pub.add(word);
			countedPublic++;
		}
	}
	lengths.sort((a, b) => a - b);
	return {
		openers: all.mostCommon(20).map(([w, n]) => [w, n, pub.get(w) ?? 0]),
		counted,
		counted_public: countedPublic,
		median_words: lengths.length ? lengths[Math.floor((lengths.length - 1) / 2)] : 0
	};
}

function busiestDay(commits: Commit[], perDay: Counter<string>, perDayRepos: Map<string, Counter<string>>): BusiestDay | null {
	let date = '';
	let n = 0;
	for (const [d, count] of perDay) if (count > n || (count === n && d > date)) [date, n] = [d, count];
	if (!n) return null;
	const day = commits.filter((c) => c.date === date);
	const step = Math.max(1, Math.floor(day.length / 8));
	return {
		date,
		commits: n,
		tied_with: [...perDay].filter(([d, count]) => count === n && d !== date).map(([d]) => d).sort(),
		repos: perDayRepos.get(date)!.mostCommon(),
		first: day[0].time,
		last: day[day.length - 1].time,
		add: day.reduce((s, c) => s + c.files.reduce((t, f) => t + f.add, 0), 0),
		rem: day.reduce((s, c) => s + c.files.reduce((t, f) => t + f.rem, 0), 0),
		times: day.map((c) => c.hour * 60 + c.minute),
		samples: day
			.filter((_, i) => i % step === 0)
			.slice(0, 8)
			.map((c) => ({ repo: c.repo, private: c.private, time: c.time, subject: c.subject }))
	};
}
