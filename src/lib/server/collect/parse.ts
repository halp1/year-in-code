/** Parsing for the `git log` output the collector requests. */

export const FIELD = '\x1f';
export const RECORD = '\x1e';
const TRAILER_SEP = '\x1d';

/** Pretty format matching `parseLog`. Each record starts with RECORD. */
export const LOG_FORMAT =
	'%x1e' + ['%H', '%an', '%ae', '%aI', '%P', '%s', '%(trailers:key=Co-authored-by,valueonly,separator=%x1d)'].join('%x1f');

export interface FileStat {
	path: string;
	add: number;
	rem: number;
	binary: boolean;
}

export interface RawCommit {
	sha: string;
	name: string;
	email: string;
	/** Author date exactly as `%aI` printed it, with the author's own offset. */
	iso: string;
	parents: string[];
	subject: string;
	coauthors: string[];
	files: FileStat[];
}

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;
const BRACE = /\{([^{}]*) => ([^{}]*)\}/g;

/** Turns numstat rename syntax (`a/{x => y}/b`, `old => new`) into the new path. */
export function resolvePath(raw: string): string {
	if (raw.includes('{') && raw.includes(' => ')) {
		return raw
			.replace(BRACE, (_m, _from: string, to: string) => to)
			.replace(/\/{2,}/g, '/')
			.replace(/^\/+|\/+$/g, '');
	}
	const arrow = raw.indexOf(' => ');
	return arrow === -1 ? raw : raw.slice(arrow + 4);
}

/** Parses one record (the text after a RECORD separator). Returns null for anything malformed. */
export function parseRecord(block: string): RawCommit | null {
	const nl = block.indexOf('\n');
	const head = nl === -1 ? block : block.slice(0, nl);
	const body = nl === -1 ? '' : block.slice(nl + 1);
	const parts = head.split(FIELD);
	if (parts.length < 7) return null;
	const [sha, name, email, iso, parents, subject, coauth] = parts;
	if (!WALL.test(iso)) return null;
	const files: FileStat[] = [];
	for (const line of body.split('\n')) {
		const cols = line.split('\t');
		if (cols.length !== 3) continue;
		const [add, rem, path] = cols;
		const binary = add === '-';
		files.push({
			path: resolvePath(path),
			add: binary ? 0 : Number.parseInt(add, 10) || 0,
			rem: binary ? 0 : Number.parseInt(rem, 10) || 0,
			binary
		});
	}
	return {
		sha,
		name,
		email,
		iso,
		parents: parents.split(' ').filter(Boolean),
		subject,
		coauthors: coauth.split(TRAILER_SEP).filter((c) => c.trim()),
		files
	};
}

export function parseLog(out: string): RawCommit[] {
	return out
		.split(RECORD)
		.slice(1)
		.map(parseRecord)
		.filter((c): c is RawCommit => c !== null);
}

export interface WallClock {
	date: string;
	time: string;
	year: number;
	/** 1 to 12. */
	month: number;
	hour: number;
	minute: number;
	/** 0 is Monday. */
	weekday: number;
}

/** The author's own wall clock, read from the ISO digits with no time zone conversion. */
export function wallClock(iso: string): WallClock {
	const m = WALL.exec(iso);
	if (!m) throw new Error(`not an ISO date: ${iso}`);
	const [year, month, day, hour, minute] = m.slice(1).map(Number);
	const sundayFirst = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
	return {
		date: `${m[1]}-${m[2]}-${m[3]}`,
		time: `${m[4]}:${m[5]}`,
		year,
		month,
		hour,
		minute,
		weekday: (sundayFirst + 6) % 7
	};
}
