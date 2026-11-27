/**
 * The deck contract, `schema_version` 1. The collector produces it, `decks.data`
 * stores it, the deck UI renders it, and redaction maps it to a public copy of
 * the same shape. Raw commits are never stored.
 *
 * Dates are `YYYY-MM-DD` and times `HH:MM`, both on the author's own wall clock.
 * Every place a repo name, commit message or path appears carries `private`, so
 * redaction can act without looking anything up.
 */

export const SCHEMA_VERSION = 1;

/** One commit, reduced to what a card shows. */
export interface Brief {
	repo: string;
	private: boolean;
	date: string;
	time: string;
	subject: string;
}

export interface Feeling extends Brief {
	/** Number of FEELINGS phrases in the subject. `funniest` is the max, ties to the latest. */
	hits: number;
}

export interface Revert extends Brief {
	reverted: string;
	original: Brief | null;
}

export interface DeckRepo {
	repo: string;
	private: boolean;
	commits: number;
	add: number;
	rem: number;
	first: string;
	last: string;
	days: Record<string, number>;
	top_lang: string;
}

export interface Totals {
	commits: number;
	repos: number;
	active_days: number;
	add: number;
	rem: number;
	code_add: number;
	code_rem: number;
	files_touched: number;
	merges: number;
	weekend: number;
	late_night: number;
	/** Commits carrying any Co-authored-by trailer. */
	coauthored: number;
	/** Repos whose oldest commit is from DECK_YEAR and is the user's. */
	repos_born: string[];
}

/** `[repo, commits]`, most first. Repo names here are subject to redaction. */
export type RepoCount = [repo: string, commits: number];

export interface BusiestDay {
	date: string;
	commits: number;
	tied_with: string[];
	repos: RepoCount[];
	first: string;
	last: string;
	add: number;
	rem: number;
	/** Minutes after midnight, one per commit. */
	times: number[];
	samples: { repo: string; private: boolean; time: string; subject: string }[];
}

export interface TopFile {
	repo: string;
	private: boolean;
	/** Path inside the repo. */
	path: string;
	commits: number;
	churn: number;
}

export interface BiggestCommit {
	repo: string;
	private: boolean;
	sha: string;
	date: string;
	subject: string;
	lines: number;
	files: number;
}

export interface SkippedRepo {
	repo: string;
	private: boolean;
	/** e.g. "too large", "clone failed", "clone timed out", "empty". */
	reason: string;
}

/** `[word, commits, commits in public repos]`. The public count lets redaction drop words seen only in private messages. */
export type Opener = [word: string, commits: number, public_commits: number];

export interface Messages {
	/** Most common first, up to 20. */
	openers: Opener[];
	/** Non-merge commits that have an opener, all repos and public repos only. */
	counted: number;
	counted_public: number;
	/** Median words in a commit subject. */
	median_words: number;
}

export interface DeckData {
	schema_version: typeof SCHEMA_VERSION;
	year: number;
	/** ISO instant the deck was computed. */
	generated: string;
	/** ISO instant the newest included history was fetched (the sync time). */
	through_at: string;
	/** `Name <email>` strings that matched. Owner only, removed by redaction. */
	identities: string[];
	totals: Totals;
	per_day: Record<string, number>;
	per_day_repos: Record<string, RepoCount[]>;
	/** 12 entries, January first. */
	per_month: number[];
	/** 24 entries. */
	hours: number[];
	/** 7 entries, Monday first. */
	weekdays: number[];
	/** Most commits first. */
	repos: DeckRepo[];
	languages: { lang: string; touches: number; lines: number }[];
	types: Record<string, number>;
	type_sequence: string[];
	conventional_by_month: { month: number; total: number; conventional: number }[];
	/** How messages start. Absent in decks built before it existed. */
	messages?: Messages;
	/** Null with zero commits. */
	streak: { days: number; start: string; end: string } | null;
	busiest_day: BusiestDay | null;
	/** Up to 12, lockfiles excluded. */
	top_files: TopFile[];
	first_commit: Brief | null;
	last_commit: Brief | null;
	late_night: {
		count: number;
		/** Hours 0 to 4. */
		by_hour: number[];
		latest: Brief | null;
		samples: Brief[];
	};
	fun: {
		biggest_commit: BiggestCommit | null;
		reverts: Revert[];
		most_reverted: [subject: string, count: number] | null;
		feelings: Feeling[];
		no_clue_count: number;
		funniest: Feeling | null;
		top_words: string[];
		/** Shortest non-merge message, ties to the latest. Absent in older decks. */
		shortest?: Brief | null;
		/** Same, from public repos only, so share pages can still show one. */
		shortest_public?: Brief | null;
		/** The commit that removed the most lines, when it removed more than it added. `lines` counts removals. */
		cleanup?: BiggestCommit | null;
	};
	excluded: {
		duplicate_commits: number;
		/** Per repo counts only. No names or emails of other authors. */
		other_author_commits: Record<string, number>;
	};
	skipped: SkippedRepo[];
}

/** What the collector reports to the worker as it goes. */
export interface SyncProgress {
	repos_total: number;
	repos_done: number;
	current: string | null;
}

/** Author identities the settings page can offer to confirm. Never counted automatically. */
export interface IdentityCandidate {
	email: string;
	name: string;
	commits: number;
}
