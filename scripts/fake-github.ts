#!/usr/bin/env node
/**
 * A local stand-in for github.com and api.github.com, for driving the connect,
 * sync and deck flow end to end in dev. Never used in production (config
 * rejects GITHUB_API_BASE there).
 *
 *   node scripts/fake-github.ts [--port=4010] [--dir=tmp/fake-github]
 *
 * Then run the app and worker with
 *   GITHUB_API_BASE=http://127.0.0.1:4010
 *   GITHUB_GIT_BASE=<dir>/repos
 *
 * It creates a few bare repos with commits spread over the year, authored by
 * the fake user "octo" (id 1001), one teammate and a stranger.
 */
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (name: string, def: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? def;

const port = Number(arg('port', '4010'));
const dir = resolve(arg('dir', 'tmp/fake-github'));
const year = Number(process.env.DECK_YEAR ?? 2026);

const USER = { id: 1001, login: 'octo', name: 'Octo Cat', avatar_url: null };
const EMAILS = [
	{ email: 'octo@example.com', verified: true, primary: true },
	{ email: 'old-octo@example.com', verified: false, primary: false }
];
const INSTALLATION = { id: 77, account: { login: USER.login, id: USER.id }, app_slug: 'in-code-dev' };

interface FakeRepo {
	name: string;
	private: boolean;
	created: string;
}
const REPOS: FakeRepo[] = [
	{ name: 'tinyos', private: false, created: `${year}-02-01T00:00:00Z` },
	{ name: 'secret-plans', private: true, created: `${year}-04-10T00:00:00Z` },
	{ name: 'dotfiles', private: false, created: `${year - 3}-06-01T00:00:00Z` }
];

function git(cwd: string, args: string[], env: Record<string, string> = {}) {
	return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
}

function rand(seed: number) {
	let s = seed;
	return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

const SUBJECTS = [
	'feat: add scheduler',
	'fix: off by one in the ring buffer',
	'idk why this works',
	'docs: explain the boot sequence',
	'refactor: split the parser',
	'oops',
	'wip',
	'test: cover the allocator',
	'chore: bump deps',
	'make it fast i think'
];

function buildRepos() {
	const work = join(dir, 'work');
	const repos = join(dir, 'repos', USER.login);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	mkdirSync(repos, { recursive: true });
	const r = rand(7);
	for (const [ri, repo] of REPOS.entries()) {
		const wd = join(work, repo.name);
		mkdirSync(wd);
		git(wd, ['init', '-q', '-b', 'main']);
		const n = [60, 25, 12][ri];
		for (let i = 0; i < n; i++) {
			const month = Math.min(11, Math.floor(r() * (ri === 2 ? 12 : 11)));
			const day = 1 + Math.floor(r() * 27);
			const hour = Math.floor(r() * 24);
			const tz = ['-0500', '+0100', '-0800'][i % 3];
			const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}:00${tz}`;
			const author =
				i % 9 === 4
					? { name: 'Mona Teammate', email: 'mona@example.org' }
					: i % 7 === 3
						? { name: 'Octo Cat', email: 'octo@laptop.local' }
						: i % 2
							? { name: 'Octo Cat', email: `${USER.id}+${USER.login}@users.noreply.github.com` }
							: { name: 'octo', email: 'octo@example.com' };
			const ext = ['ts', 'rs', 'md', 'svelte', 'py'][i % 5];
			const file = `src/file${i % 6}.${ext}`;
			mkdirSync(join(wd, 'src'), { recursive: true });
			execFileSync('sh', ['-c', `seq 1 ${5 + Math.floor(r() * 80)} >> ${JSON.stringify(file)}`], { cwd: wd });
			git(wd, ['add', '-A']);
			git(wd, ['commit', '-q', '-m', SUBJECTS[Math.floor(r() * SUBJECTS.length)]], {
				GIT_AUTHOR_NAME: author.name,
				GIT_AUTHOR_EMAIL: author.email,
				GIT_AUTHOR_DATE: date,
				GIT_COMMITTER_NAME: author.name,
				GIT_COMMITTER_EMAIL: author.email,
				GIT_COMMITTER_DATE: date
			});
		}
		git(work, ['clone', '-q', '--bare', wd, join(repos, `${repo.name}.git`)]);
	}
	return join(dir, 'repos');
}

function repoJson(repo: FakeRepo, i: number) {
	return {
		id: 5000 + i,
		name: repo.name,
		full_name: `${USER.login}/${repo.name}`,
		private: repo.private,
		fork: false,
		size: 120,
		created_at: repo.created,
		pushed_at: `${year}-11-${String(20 + i).padStart(2, '0')}T12:00:00Z`,
		default_branch: 'main'
	};
}

const gitBase = existsSync(join(dir, 'repos')) && process.argv.includes('--keep') ? join(dir, 'repos') : buildRepos();

const json = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
	res.writeHead(status, { 'content-type': 'application/json' });
	res.end(JSON.stringify(body));
};

let tokenCounter = 0;
const server = createServer((req, res) => {
	const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
	const p = url.pathname;
	const authed = (req.headers.authorization ?? '').startsWith('Bearer fake-');
	console.log(req.method, p);

	if (p === '/login/oauth/authorize') {
		const back = new URL(url.searchParams.get('redirect_uri')!);
		back.searchParams.set('code', 'fake-code');
		back.searchParams.set('state', url.searchParams.get('state') ?? '');
		res.writeHead(302, { location: back.toString() }).end();
		return;
	}
	if (p.startsWith('/apps/') && p.endsWith('/installations/new')) {
		const origin = process.env.ORIGIN ?? 'http://localhost:5173';
		res.writeHead(302, { location: `${origin}/auth/github/callback?installation_id=${INSTALLATION.id}&setup_action=install` }).end();
		return;
	}
	if (p === '/login/oauth/access_token' && req.method === 'POST') {
		tokenCounter++;
		json(res, 200, {
			access_token: `fake-access-${tokenCounter}`,
			expires_in: 28800,
			refresh_token: `fake-refresh-${tokenCounter}`,
			refresh_token_expires_in: 15897600,
			token_type: 'bearer'
		});
		return;
	}
	if (p.startsWith('/applications/') && p.endsWith('/grant') && req.method === 'DELETE') {
		res.writeHead(204).end();
		return;
	}
	if (!authed) return json(res, 401, { message: 'Bad credentials' });
	if (p === '/user') return json(res, 200, USER);
	if (p === '/user/emails') return json(res, 200, EMAILS);
	if (p === '/user/installations') return json(res, 200, { total_count: 1, installations: [INSTALLATION] });
	if (p === `/user/installations/${INSTALLATION.id}/repositories`) {
		const page = Number(url.searchParams.get('page') ?? 1);
		return json(res, 200, { total_count: REPOS.length, repositories: page === 1 ? REPOS.map(repoJson) : [] });
	}
	json(res, 404, { message: 'Not Found' });
});

server.listen(port, '127.0.0.1', () => {
	console.log(`fake GitHub on http://127.0.0.1:${port}`);
	console.log(`GITHUB_API_BASE=http://127.0.0.1:${port}`);
	console.log(`GITHUB_GIT_BASE=${gitBase}`);
});
