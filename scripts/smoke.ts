#!/usr/bin/env node
/**
 * Thin HTTP smoke test against the built server: health, the pre-release
 * redirect on /deck, and a 404 share page. Starts build/index.js on a free
 * port with a throwaway database and a release time in the future.
 *
 *   node scripts/smoke.ts
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = 3900 + Math.floor(Math.random() * 90);
const dir = mkdtempSync(join(tmpdir(), 'in-code-smoke-'));
const origin = `http://127.0.0.1:${port}`;

const server = spawn('node', ['build/index.js'], {
	env: {
		...process.env,
		NODE_ENV: 'production',
		PORT: String(port),
		HOST: '127.0.0.1',
		ORIGIN: origin,
		DATABASE_PATH: join(dir, 'smoke.db'),
		GITHUB_CLIENT_ID: 'smoke',
		GITHUB_CLIENT_SECRET: 'smoke',
		GITHUB_APP_SLUG: 'smoke',
		GITHUB_WEBHOOK_SECRET: 'smoke',
		TOKEN_ENC_KEY: randomBytes(32).toString('base64'),
		RELEASE_AT: '2999-01-01T00:00:00Z',
		CLOCK_OVERRIDE: '',
		GITHUB_API_BASE: '',
		GITHUB_GIT_BASE: ''
	},
	stdio: ['ignore', 'inherit', 'inherit']
});

const failures: string[] = [];
function check(name: string, ok: boolean, detail: string) {
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${detail}`}`);
	if (!ok) failures.push(name);
}

try {
	let up = false;
	for (let i = 0; i < 60 && !up; i++) {
		await new Promise((r) => setTimeout(r, 250));
		up = await fetch(`${origin}/healthz`).then((r) => r.ok, () => false);
	}
	check('server starts and /healthz is ok', up, 'no healthy response in 15 s');

	const deck = await fetch(`${origin}/deck`, { redirect: 'manual' });
	check('/deck redirects before release', deck.status === 303 && deck.headers.get('location') === '/', `${deck.status} ${deck.headers.get('location')}`);

	const share = await fetch(`${origin}/u/nobody-here`, { redirect: 'manual' });
	check('/u/<unknown> is 404', share.status === 404, String(share.status));

	const og = await fetch(`${origin}/u/nobody-here/og.png`, { redirect: 'manual' });
	check('/u/<unknown>/og.png is 404', og.status === 404, String(og.status));

	const status = await fetch(`${origin}/api/status`);
	check('/api/status needs a session', status.status === 401, String(status.status));

	const csrf = await fetch(`${origin}/auth/logout`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' },
		body: 'x=1'
	});
	check('cross-site form posts are rejected', csrf.status === 403, String(csrf.status));

	const hook = await fetch(`${origin}/webhooks/github`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-github-event': 'ping', 'x-hub-signature-256': 'sha256=00' },
		body: '{}'
	});
	check('unsigned webhooks are rejected', hook.status === 401, String(hook.status));
} finally {
	server.kill('SIGTERM');
	rmSync(dir, { recursive: true, force: true });
}

if (failures.length) {
	console.error(`smoke: ${failures.length} failed`);
	process.exit(1);
}
console.log('smoke: all passed');
