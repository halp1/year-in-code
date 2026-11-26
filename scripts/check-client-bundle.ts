#!/usr/bin/env node
/**
 * Fails the build if anything in build/client could hint at the early preview
 * or leak server configuration. Runs after `vite build`.
 *
 *   node scripts/check-client-bundle.ts [dir]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? 'build/client';

const ENV_NAMES = [
	'GITHUB_CLIENT_ID',
	'GITHUB_CLIENT_SECRET',
	'GITHUB_APP_SLUG',
	'GITHUB_WEBHOOK_SECRET',
	'TOKEN_ENC_KEY',
	'ADMIN_GITHUB_IDS',
	'RESEND_API_KEY',
	'EMAIL_FROM',
	'VAPID_PRIVATE_KEY',
	'VAPID_SUBJECT',
	'CLOCK_OVERRIDE',
	'GITHUB_API_BASE',
	'GITHUB_GIT_BASE',
	'MAX_REPO_KB',
	'WORK_DIR',
	'DATABASE_PATH'
];

const words = [/admin/i, /preview/i, ...ENV_NAMES.map((n) => new RegExp(`\\b${n}\\b`))];

const ids = (process.env.ADMIN_GITHUB_IDS ?? '')
	.split(',')
	.map((s) => s.trim())
	.filter(Boolean);
const idPatterns = ids.map((id) => new RegExp(`(?<![0-9])${id}(?![0-9])`));

const secrets = ['GITHUB_CLIENT_SECRET', 'GITHUB_WEBHOOK_SECRET', 'TOKEN_ENC_KEY', 'RESEND_API_KEY', 'VAPID_PRIVATE_KEY']
	.map((k) => process.env[k])
	.filter((v): v is string => !!v && v.length >= 8);

function* files(dir: string): Generator<string> {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) yield* files(path);
		else yield path;
	}
}

const TEXT = /\.(js|mjs|css|html|json|webmanifest|svg|txt|map)$/;
const problems: string[] = [];
let scanned = 0;

for (const path of files(root)) {
	const rel = relative(root, path);
	for (const re of [/admin/i, /preview/i]) if (re.test(rel)) problems.push(`${rel}: file name matches ${re}`);
	if (!TEXT.test(path)) continue;
	scanned++;
	const text = readFileSync(path, 'utf8');
	for (const re of [...words, ...idPatterns]) {
		const m = re.exec(text);
		if (m) {
			const at = Math.max(0, m.index - 40);
			problems.push(`${rel}: ${re} near "${text.slice(at, m.index + m[0].length + 40).replace(/\s+/g, ' ')}"`);
		}
	}
	for (const s of secrets) if (text.includes(s)) problems.push(`${rel}: contains a configured secret value`);
}

if (scanned === 0) {
	console.error(`check-client-bundle: no files scanned under ${root}. Did the build run?`);
	process.exit(1);
}
if (problems.length) {
	console.error(`check-client-bundle: ${problems.length} problem(s)\n${problems.map((p) => `  ${p}`).join('\n')}`);
	process.exit(1);
}
console.log(`check-client-bundle: ${scanned} files clean`);
