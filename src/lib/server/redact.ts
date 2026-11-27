/**
 * The public copy of a deck. Private repo names become "private repo N"
 * (numbered by commits, stable for the same data), and private commit
 * messages, paths, identities and skipped repos are dropped. The output is
 * rebuilt field by field, so anything not listed here never leaves the server.
 */
import type { Brief, DeckData, Feeling, RepoCount, Revert } from '../deck/types.ts';

const later = (a: Brief, b: Brief) => `${a.date} ${a.time}` > `${b.date} ${b.time}`;

export function redact(d: DeckData): DeckData {
	const known = new Map<string, boolean>();
	const mark = (repo: string, priv: boolean) => known.set(repo, (known.get(repo) ?? false) || priv);
	for (const r of d.repos) mark(r.repo, r.private);
	for (const x of [
		...d.top_files,
		...d.skipped,
		...d.fun.feelings,
		...d.fun.reverts,
		...d.late_night.samples,
		...(d.busiest_day?.samples ?? []),
		d.first_commit,
		d.last_commit,
		d.late_night.latest,
		d.fun.biggest_commit,
		d.fun.funniest
	]) {
		if (x) mark(x.repo, x.private);
	}
	// Repos only other authors touched carry no flag. Treat them as private.
	for (const repo of Object.keys(d.excluded.other_author_commits)) if (!known.has(repo)) mark(repo, true);

	const alias = new Map<string, string>();
	const ranked = [...d.repos].filter((r) => r.private).sort((a, b) => b.commits - a.commits || a.repo.localeCompare(b.repo));
	const rest = [...known].filter(([repo, priv]) => priv && !ranked.some((r) => r.repo === repo)).map(([repo]) => repo).sort();
	[...ranked.map((r) => r.repo), ...rest].forEach((repo, i) => alias.set(repo, `private repo ${i + 1}`));

	const isPrivate = (repo: string) => known.get(repo) ?? true;
	const name = (repo: string) => alias.get(repo) ?? (isPrivate(repo) ? 'a private repo' : repo);
	const counts = (rows: RepoCount[]): RepoCount[] => rows.map(([repo, n]) => [name(repo), n]);
	const brief = <T extends Brief>(b: T): Brief => ({
		repo: name(b.repo),
		private: b.private,
		date: b.date,
		time: b.time,
		subject: b.private ? '' : b.subject
	});
	const pub = <T extends { private: boolean }>(xs: T[]) => xs.filter((x) => !x.private);

	const feelings: Feeling[] = pub(d.fun.feelings).map((f) => ({ ...brief(f), hits: f.hits }));
	const funniest = feelings.reduce<Feeling | null>(
		(best, f) => (!best || f.hits > best.hits || (f.hits === best.hits && later(f, best)) ? f : best),
		null
	);

	const reverts: Revert[] = pub(d.fun.reverts).map((r) => ({
		...brief(r),
		reverted: r.reverted,
		original: r.original && !r.original.private ? brief(r.original) : null
	}));
	const revertCounts = new Map<string, number>();
	for (const r of reverts) revertCounts.set(r.reverted, (revertCounts.get(r.reverted) ?? 0) + 1);
	const most = [...revertCounts].sort((a, b) => b[1] - a[1])[0] ?? null;

	const lateSamples = pub(d.late_night.samples).map(brief);
	const latest =
		d.late_night.latest && !d.late_night.latest.private
			? brief(d.late_night.latest)
			: (lateSamples.reduce<Brief | null>((a, b) => (!a || b.time > a.time ? b : a), null) ?? null);

	const big = d.fun.biggest_commit;
	const busy = d.busiest_day;
	const allPublic = d.repos.every((r) => !r.private) && d.skipped.every((s) => !s.private);

	return {
		schema_version: d.schema_version,
		year: d.year,
		generated: d.generated,
		through_at: d.through_at,
		identities: [],
		totals: { ...d.totals, repos_born: d.totals.repos_born.map(name) },
		per_day: { ...d.per_day },
		per_day_repos: Object.fromEntries(Object.entries(d.per_day_repos).map(([day, rows]) => [day, counts(rows)])),
		per_month: [...d.per_month],
		hours: [...d.hours],
		weekdays: [...d.weekdays],
		repos: d.repos.map((r) => ({ ...r, days: { ...r.days }, repo: name(r.repo) })),
		languages: d.languages.map((l) => ({ ...l })),
		types: { ...d.types },
		type_sequence: [...d.type_sequence],
		conventional_by_month: d.conventional_by_month.map((m) => ({ ...m })),
		// Opening words come from messages, so only public repos count toward them.
		...(d.messages && {
			messages: {
				openers: d.messages.openers
					.filter(([, , pub]) => pub > 0)
					.sort((a, b) => b[2] - a[2])
					.map(([word, , pub]) => [word, pub, pub] as [string, number, number]),
				counted: d.messages.counted_public,
				counted_public: d.messages.counted_public,
				median_words: d.messages.median_words
			}
		}),
		streak: d.streak && { ...d.streak },
		busiest_day: busy && {
			date: busy.date,
			commits: busy.commits,
			tied_with: [...busy.tied_with],
			repos: counts(busy.repos),
			first: busy.first,
			last: busy.last,
			add: busy.add,
			rem: busy.rem,
			times: [...busy.times],
			samples: pub(busy.samples).map((s) => ({ repo: name(s.repo), private: false, time: s.time, subject: s.subject }))
		},
		top_files: pub(d.top_files).map((f) => ({ ...f })),
		first_commit: d.first_commit && brief(d.first_commit),
		last_commit: d.last_commit && brief(d.last_commit),
		late_night: { count: d.late_night.count, by_hour: [...d.late_night.by_hour], latest, samples: lateSamples },
		fun: {
			biggest_commit: big && {
				repo: name(big.repo),
				private: big.private,
				sha: big.private ? '' : big.sha,
				date: big.date,
				subject: big.private ? '' : big.subject,
				lines: big.lines,
				files: big.files
			},
			reverts,
			most_reverted: most,
			feelings,
			no_clue_count: d.fun.no_clue_count,
			funniest,
			top_words: allPublic ? [...d.fun.top_words] : [],
			...('cleanup' in d.fun && {
				cleanup: d.fun.cleanup && {
					repo: name(d.fun.cleanup.repo),
					private: d.fun.cleanup.private,
					sha: d.fun.cleanup.private ? '' : d.fun.cleanup.sha,
					date: d.fun.cleanup.date,
					subject: d.fun.cleanup.private ? '' : d.fun.cleanup.subject,
					lines: d.fun.cleanup.lines,
					files: d.fun.cleanup.files
				}
			}),
			...('shortest' in d.fun && {
				shortest: d.fun.shortest_public ? brief(d.fun.shortest_public) : null,
				shortest_public: d.fun.shortest_public ? brief(d.fun.shortest_public) : null
			})
		},
		excluded: {
			duplicate_commits: d.excluded.duplicate_commits,
			other_author_commits: Object.fromEntries(Object.entries(d.excluded.other_author_commits).map(([repo, n]) => [name(repo), n]))
		},
		skipped: []
	};
}
