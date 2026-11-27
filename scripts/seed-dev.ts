#!/usr/bin/env node
/**
 * Dev only. Converts an old Wrapped data.json into a DeckData, saves it for a
 * user and prints a session cookie.
 *
 *   node scripts/seed-dev.ts [data.json] [--id=1] [--login=halp] [--private=moch,mimic] [--no-share]
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { getDb } from '../src/lib/server/db/index.ts';
import { createSession, SESSION_COOKIE } from '../src/lib/server/sessions.ts';
import { saveDeck, upsertUser } from '../src/lib/server/users.ts';
import { SCHEMA_VERSION, type Brief, type DeckData, type Feeling } from '../src/lib/deck/types.ts';

const DEFAULT_SOURCE = '/Users/halp/work/general/thanksgiving/wrapped/data.json';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		id: { type: 'string', default: '1' },
		login: { type: 'string', default: 'halp' },
		private: { type: 'string', default: '' },
		'no-share': { type: 'boolean', default: false }
	}
});

const FEELINGS =
	/\b(idk|no clu[ed]|no clue|guh|please save me|hope|i think|i mean|cooking|oops|fumbled|something something|or smt|or something|ig|lgtm|cooked|in theory|stil doesn't|doesn't work|actually works|i'm doing|im doing)\b/gi;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Old = any;

function convert(old: Old, privateRepos: Set<string>): DeckData {
	const priv = (repo: string) => privateRepos.has(repo);
	const brief = (b: Old): Brief => ({ repo: b.repo, private: priv(b.repo), date: b.date, time: b.time, subject: b.subject });
	const feelings: Feeling[] = (old.fun.feelings as Old[]).map((f) => ({
		...brief(f),
		hits: (f.subject.match(FEELINGS) ?? []).length
	}));
	const funniest = feelings.reduce<Feeling | null>(
		(best, f) => (!best || f.hits > best.hits || (f.hits === best.hits && `${f.date}${f.time}` >= `${best.date}${best.time}`) ? f : best),
		null
	);
	const b = old.busiest_day;
	const big = old.fun.biggest_commit;
	const { coauthored_claude, ...totals } = old.totals;
	return {
		schema_version: SCHEMA_VERSION,
		year: old.year,
		generated: new Date(old.generated).toISOString(),
		through_at: new Date(old.generated).toISOString(),
		identities: old.identities,
		totals: { ...totals, coauthored: coauthored_claude ?? 0 },
		per_day: old.per_day,
		per_day_repos: old.per_day_repos,
		per_month: old.per_month,
		hours: old.hours,
		weekdays: old.weekdays,
		repos: (old.repos as Old[]).map((r) => ({ ...r, private: priv(r.repo) })),
		languages: old.languages,
		types: old.types,
		type_sequence: old.type_sequence,
		conventional_by_month: old.conventional_by_month,
		streak: old.streak,
		busiest_day: b && { ...b, samples: (b.samples as Old[]).map((s) => ({ ...s, private: priv(s.repo) })) },
		top_files: (old.top_files as Old[]).map((f) => {
			const [repo, ...rest] = f.file.split('/');
			return { repo, private: priv(repo), path: rest.join('/'), commits: f.commits, churn: f.churn };
		}),
		first_commit: old.first_commit && brief(old.first_commit),
		last_commit: old.last_commit && brief(old.last_commit),
		late_night: {
			count: old.late_night.count,
			by_hour: old.late_night.by_hour,
			latest: old.late_night.latest && brief(old.late_night.latest),
			samples: (old.late_night.samples as Old[]).map(brief)
		},
		fun: {
			biggest_commit: big && { ...big, private: priv(big.repo) },
			reverts: (old.fun.reverts as Old[]).map((r) => ({
				...brief(r),
				reverted: r.reverted,
				original: r.original ? brief(r.original) : null
			})),
			most_reverted: old.fun.most_reverted,
			feelings,
			no_clue_count: old.fun.no_clue_count,
			funniest,
			top_words: old.fun.top_words
		},
		excluded: {
			duplicate_commits: old.excluded.duplicate_commits,
			other_author_commits: Object.fromEntries(
				Object.entries(old.excluded.other_authors as Record<string, { commits: number }>).map(([repo, o]) => [repo, o.commits])
			)
		},
		skipped: (old.excluded.skipped_dirs as Old[])
			.filter((s) => s.reason !== 'no .git')
			.slice(0, 2)
			.map((s, i) => ({ repo: s.repo, private: false, reason: i ? 'clone failed' : 'too large' }))
	};
}

const source = positionals[0] ?? DEFAULT_SOURCE;
const privateRepos = new Set(values.private.split(',').map((s) => s.trim()).filter(Boolean));
const deck = convert(JSON.parse(readFileSync(source, 'utf8')), privateRepos);

const db = getDb();
const now = Math.floor(Date.now() / 1000);
const user = upsertUser(db, { id: Number(values.id), login: values.login, name: null, avatar_url: null }, now);
db.prepare('UPDATE users SET share_enabled = ? WHERE id = ?').run(values['no-share'] ? 0 : 1, user.id);
saveDeck(db, user.id, deck, now);
const { token } = createSession(db, user.id, now);

console.log(`Seeded @${user.login} (id ${user.id}): ${deck.totals.commits} commits, ${deck.repos.length} repos, private: ${[...privateRepos].join(', ') || 'none'}`);
console.log(`\n${SESSION_COOKIE}=${token}\n`);
console.log(`curl -b '${SESSION_COOKIE}=${token}' http://localhost:5173/deck`);
console.log(`Browser: document.cookie = '${SESSION_COOKIE}=${token}; path=/'`);
console.log(`Before release, start vite with ADMIN_GITHUB_IDS=${user.id} (or CLOCK_OVERRIDE=2026-12-16T00:00:00Z) to see /deck and /u/${user.login}.`);
