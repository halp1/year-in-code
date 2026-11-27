/**
 * Bare shallow clone of one repo and the `git log --numstat` that feeds the
 * aggregator. Every git process runs with no shell, no hooks, no global or
 * system config and no prompts. The token reaches git only through env config.
 *
 * `--shallow-since` makes every commit whose parents are older than the cutoff
 * a graft root, so numstat would count its whole tree as added. Worse, a merge
 * of an old branch becomes a root and hides everything behind it. `repair`
 * fetches the parents of every in-range root so the diffs and history match a
 * full clone for the year.
 */
import { execFile, type ExecFileException } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { config } from '../config.ts';
import { LOG_FORMAT, parseLog, FIELD, type RawCommit } from './parse.ts';

export const CLONE_TIMEOUT_MS = 10 * 60_000;
export const LOG_TIMEOUT_MS = 5 * 60_000;
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
const MAX_REPAIR_ROUNDS = 25;
const SHA = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

export interface FetchOptions {
	url: string;
	token: string | null;
	year: number;
	workDir: string;
	allowFileProtocol: boolean;
	/** Also read the oldest fetched commit, for repos_born. */
	wantOldest: boolean;
	cloneTimeoutMs?: number;
	logTimeoutMs?: number;
	signal?: AbortSignal;
}

export interface RepoLog {
	commits: RawCommit[];
	oldest: { iso: string; email: string } | null;
}

export type FetchHistory = (opts: FetchOptions) => Promise<RepoLog>;

/** A repo that could not be read. `reason` goes into DeckData.skipped. */
export class GitFailure extends Error {
	readonly reason: string;
	constructor(reason: string, detail: string) {
		super(`${reason}: ${detail}`);
		this.reason = reason;
	}
}

/** Removes `path` only when it resolves strictly inside `workDir`. */
export async function removeInside(workDir: string, path: string): Promise<void> {
	const root = resolve(workDir);
	const target = resolve(path);
	if (root === sep || !target.startsWith(root + sep)) throw new Error(`refusing to remove ${target} outside ${root}`);
	await rm(target, { recursive: true, force: true });
}

/** Empties WORK_DIR, leaving the directory itself. */
export async function wipeWorkDir(workDir: string = config().workDir): Promise<void> {
	await mkdir(workDir, { recursive: true });
	for (const entry of await readdir(workDir)) await removeInside(workDir, join(workDir, entry));
}

function gitEnv(opts: FetchOptions, url: string): NodeJS.ProcessEnv {
	const settings: [string, string][] = [
		['core.hooksPath', '/dev/null'],
		['core.quotepath', 'off'],
		['protocol.file.allow', opts.allowFileProtocol ? 'always' : 'never'],
		['protocol.ext.allow', 'never'],
		['fetch.recurseSubmodules', 'false'],
		['credential.helper', '']
	];
	if (opts.token) {
		const basic = Buffer.from(`x-access-token:${opts.token}`).toString('base64');
		settings.push([`http.${url}.extraHeader`, `Authorization: Basic ${basic}`]);
	}
	const env: NodeJS.ProcessEnv = {
		PATH: process.env.PATH,
		HOME: opts.workDir,
		TZ: 'UTC',
		LC_ALL: 'C',
		GIT_TERMINAL_PROMPT: '0',
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_COUNT: String(settings.length)
	};
	settings.forEach(([k, v], i) => {
		env[`GIT_CONFIG_KEY_${i}`] = k;
		env[`GIT_CONFIG_VALUE_${i}`] = v;
	});
	return env;
}

export interface RunOptions {
	env: NodeJS.ProcessEnv;
	timeoutMs: number;
	signal?: AbortSignal;
	input?: string;
}

type RunError = ExecFileException & { stderr?: string };

/** Exported for tests. */
export function runRaw(args: string[], o: RunOptions): Promise<Buffer> {
	return new Promise((done, failed) => {
		const child = execFile(
			'git',
			args,
			{
				env: o.env,
				timeout: Math.max(1, o.timeoutMs),
				killSignal: 'SIGKILL',
				maxBuffer: MAX_OUTPUT_BYTES,
				encoding: 'buffer',
				signal: o.signal,
				windowsHide: true
			},
			(err, stdout, stderr) => {
				if (err) failed(Object.assign(err, { stderr: stderr.toString('utf8') }));
				else done(stdout);
			}
		);
		// git may exit or close stdin before reading all of it (EPIPE). Without a
		// listener that error is unhandled and kills the worker. The exit status
		// in the callback above is what decides success.
		child.stdin?.on('error', () => {});
		child.stdin?.end(o.input ?? '');
	});
}

async function run(args: string[], o: RunOptions): Promise<string> {
	return (await runRaw(args, o)).toString('utf8');
}

function describe(err: unknown, phase: 'clone' | 'log'): Error {
	const e = err as RunError;
	if (e.name === 'AbortError') return e;
	if (e.killed && e.signal === 'SIGKILL') return new GitFailure(`${phase} timed out`, 'git was stopped');
	if (e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return new GitFailure('history too large', 'git output limit');
	const detail = (e.stderr ?? e.message ?? '').trim().split('\n').slice(-1)[0];
	return new GitFailure(`${phase} failed`, detail);
}

interface CommitHeader {
	time: number;
	parents: string[];
}

/** Committer time and real parents, read past any shallow grafts. Missing objects are left out. */
async function headers(dir: string, shas: string[], o: RunOptions): Promise<Map<string, CommitHeader>> {
	const found = new Map<string, CommitHeader>();
	if (!shas.length) return found;
	const out = await runRaw(['--git-dir', dir, 'cat-file', '--batch'], { ...o, input: shas.join('\n') + '\n' });
	let at = 0;
	while (at < out.length) {
		const nl = out.indexOf(0x0a, at);
		if (nl === -1) break;
		const [sha, type, size] = out.toString('utf8', at, nl).split(' ');
		at = nl + 1;
		if (size === undefined) continue;
		const body = out.toString('latin1', at, at + Number(size));
		at += Number(size) + 1;
		if (type !== 'commit') continue;
		const head = body.slice(0, body.indexOf('\n\n'));
		const parents = [...head.matchAll(/^parent ([0-9a-f]+)$/gm)].map((m) => m[1]);
		const time = Number(/^committer .* (\d+) [-+]\d{4}$/m.exec(head)?.[1] ?? 0);
		found.set(sha, { time, parents });
	}
	return found;
}

async function readShallow(dir: string): Promise<string[]> {
	try {
		return (await readFile(join(dir, 'shallow'), 'utf8')).split('\n').filter((s) => SHA.test(s));
	} catch {
		return [];
	}
}

async function writeShallow(dir: string, shas: string[]): Promise<void> {
	if (shas.length) await writeFile(join(dir, 'shallow'), shas.join('\n') + '\n');
	else await unlink(join(dir, 'shallow')).catch(() => {});
}

async function repair(dir: string, since: string, cutoff: number, o: RunOptions): Promise<void> {
	for (let round = 0; round < MAX_REPAIR_ROUNDS; round++) {
		const shallow = await readShallow(dir);
		const known = await headers(dir, shallow, o);
		const roots = shallow.filter((s) => (known.get(s)?.time ?? 0) >= cutoff);
		if (!roots.length) return;
		const parents = [...new Set(roots.flatMap((s) => known.get(s)!.parents))].filter((p) => SHA.test(p));
		const present = await headers(dir, parents, o);
		const missing = parents.filter((p) => !present.has(p));
		const fetch = ['--git-dir', dir, 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--no-recurse-submodules'];
		if (missing.length) await run([...fetch, '--depth=1', 'origin', ...missing], o);
		const fetched = await headers(dir, missing, o);
		const inRange = missing.filter((p) => (fetched.get(p)?.time ?? 0) >= cutoff);
		if (inRange.length) await run([...fetch, `--shallow-since=${since}`, 'origin', ...inRange], o);
		const now = await readShallow(dir);
		await writeShallow(dir, now.filter((s) => !roots.includes(s)));
	}
}

export const fetchHistory: FetchHistory = async (opts) => {
	const url = opts.url.startsWith('/') ? `file://${opts.url}` : opts.url;
	const env = gitEnv(opts, url);
	const since = `${opts.year - 1}-12-31`;
	const cutoff = Date.UTC(opts.year - 1, 11, 31) / 1000;
	await mkdir(opts.workDir, { recursive: true });
	const dir = await mkdtemp(join(resolve(opts.workDir), 'repo-'));
	try {
		const deadline = Date.now() + (opts.cloneTimeoutMs ?? CLONE_TIMEOUT_MS);
		const cloneOpts = (): RunOptions => ({ env, signal: opts.signal, timeoutMs: deadline - Date.now() });
		try {
			await run(['clone', '--quiet', '--bare', '--no-tags', '--no-single-branch', `--shallow-since=${since}`, '--', url, dir], cloneOpts());
		} catch (err) {
			// The remote has nothing newer than the cutoff: zero commits, not an error.
			if (/no commits selected for shallow requests/.test((err as RunError).stderr ?? '')) return { commits: [], oldest: null };
			throw describe(err, 'clone');
		}
		try {
			await repair(dir, since, cutoff, cloneOpts());
		} catch (err) {
			const e = describe(err, 'clone');
			if (!(e instanceof GitFailure) || e.reason !== 'clone failed') throw e;
		}

		const logOpts: RunOptions = { env, signal: opts.signal, timeoutMs: opts.logTimeoutMs ?? LOG_TIMEOUT_MS };
		let out: string;
		try {
			out = await run(
				[
					'--git-dir', dir, 'log', '--all', '--date-order',
					`--since=${opts.year - 1}-12-30`, `--until=${opts.year + 1}-01-02`,
					`--format=${LOG_FORMAT}`, '--numstat', '-M'
				],
				logOpts
			);
		} catch (err) {
			throw describe(err, 'log');
		}
		let oldest: RepoLog['oldest'] = null;
		if (opts.wantOldest) {
			try {
				const first = (await run(['--git-dir', dir, 'log', '--all', '--date-order', '--reverse', '--format=%aI%x1f%ae'], logOpts)).split('\n')[0];
				const [iso, email] = first.split(FIELD);
				if (iso && email !== undefined) oldest = { iso, email };
			} catch (err) {
				throw describe(err, 'log');
			}
		}
		return { commits: parseLog(out), oldest };
	} finally {
		await removeInside(opts.workDir, dir);
	}
};
