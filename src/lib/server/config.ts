/**
 * Server-only configuration. Plain node CLIs (worker, admin, seed) read
 * process.env. The SvelteKit server registers `$env/dynamic/private` through
 * `useEnv` in hooks.server.ts, because `vite dev` does not copy .env into
 * process.env.
 */
import { z } from 'zod';

type Env = Record<string, string | undefined>;

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = z.preprocess(blankToUndefined, z.string().optional());
const int = (def: number) => z.preprocess(blankToUndefined, z.coerce.number().int().positive().default(def));

const schema = z
	.object({
		NODE_ENV: optional,
		ORIGIN: z.url(),
		GITHUB_CLIENT_ID: z.string().min(1),
		GITHUB_CLIENT_SECRET: z.string().min(1),
		GITHUB_APP_SLUG: z.string().min(1),
		GITHUB_WEBHOOK_SECRET: z.string().min(1),
		TOKEN_ENC_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64'),
		RELEASE_AT: z.preprocess(blankToUndefined, z.iso.datetime({ offset: true }).default('2026-12-15T17:00:00Z')),
		DECK_YEAR: int(2026),
		ADMIN_GITHUB_IDS: z.preprocess(
			blankToUndefined,
			z
				.string()
				.regex(/^\s*\d+(\s*,\s*\d+)*\s*$/, 'comma separated numeric GitHub ids')
				.optional()
		),
		RESEND_API_KEY: optional,
		EMAIL_FROM: optional,
		VAPID_PUBLIC_KEY: optional,
		VAPID_PRIVATE_KEY: optional,
		VAPID_SUBJECT: optional,
		MAX_REPO_KB: int(1_500_000),
		MAX_REPOS: int(200),
		WORKER_CONCURRENCY: int(2),
		CLONE_CONCURRENCY: int(4),
		SWEEP_HOURS: int(24),
		WORK_DIR: z.preprocess(blankToUndefined, z.string().default('/tmp/in-code')),
		CLOCK_OVERRIDE: z.preprocess(blankToUndefined, z.iso.datetime({ offset: true }).optional()),
		GITHUB_API_BASE: z.preprocess(blankToUndefined, z.url().optional()),
		GITHUB_GIT_BASE: optional
	})
	.superRefine((env, ctx) => {
		if (env.NODE_ENV !== 'production') return;
		for (const key of ['CLOCK_OVERRIDE', 'GITHUB_API_BASE', 'GITHUB_GIT_BASE'] as const) {
			if (env[key] !== undefined) ctx.addIssue({ code: 'custom', path: [key], message: 'not allowed in production' });
		}
	});

export interface Config {
	production: boolean;
	origin: string;
	github: {
		clientId: string;
		clientSecret: string;
		appSlug: string;
		webhookSecret: string;
		apiBase: string;
		/** github.com, or the fake server in dev. OAuth, authorize and install pages live here. */
		webBase: string;
		/** Prefix for clone URLs, `${gitBase}/${full_name}.git`. */
		gitBase: string;
		/** True only when a test or dev setup points gitBase at local paths. */
		allowFileProtocol: boolean;
	};
	tokenKey: Buffer;
	releaseAtMs: number;
	deckYear: number;
	adminIds: ReadonlySet<number>;
	email: { apiKey: string; from: string } | null;
	vapid: { publicKey: string; privateKey: string; subject: string } | null;
	maxRepoKb: number;
	maxRepos: number;
	workerConcurrency: number;
	/** Repos cloned at once inside one sync. Total git processes is this times workerConcurrency. */
	cloneConcurrency: number;
	sweepHours: number;
	workDir: string;
	clockOverrideMs: number | null;
}

export function parseConfig(env: Env): Config {
	const parsed = schema.safeParse(env);
	if (!parsed.success) {
		const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
		throw new Error(`Invalid configuration:\n${lines.join('\n')}`);
	}
	const e = parsed.data;
	const gitBase = (e.GITHUB_GIT_BASE ?? 'https://github.com').replace(/\/+$/, '');
	return {
		production: e.NODE_ENV === 'production',
		origin: e.ORIGIN.replace(/\/+$/, ''),
		github: {
			clientId: e.GITHUB_CLIENT_ID,
			clientSecret: e.GITHUB_CLIENT_SECRET,
			appSlug: e.GITHUB_APP_SLUG,
			webhookSecret: e.GITHUB_WEBHOOK_SECRET,
			apiBase: (e.GITHUB_API_BASE ?? 'https://api.github.com').replace(/\/+$/, ''),
			webBase: (e.GITHUB_API_BASE ?? 'https://github.com').replace(/\/+$/, ''),
			gitBase,
			allowFileProtocol: e.NODE_ENV !== 'production' && !/^https?:\/\//.test(gitBase)
		},
		tokenKey: Buffer.from(e.TOKEN_ENC_KEY, 'base64'),
		releaseAtMs: Date.parse(e.RELEASE_AT),
		deckYear: e.DECK_YEAR,
		adminIds: new Set((e.ADMIN_GITHUB_IDS ?? '').split(',').filter((s) => s.trim()).map((s) => Number(s.trim()))),
		email: e.RESEND_API_KEY && e.EMAIL_FROM ? { apiKey: e.RESEND_API_KEY, from: e.EMAIL_FROM } : null,
		vapid:
			e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY && e.VAPID_SUBJECT
				? { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY, subject: e.VAPID_SUBJECT }
				: null,
		maxRepoKb: e.MAX_REPO_KB,
		maxRepos: e.MAX_REPOS,
		workerConcurrency: e.WORKER_CONCURRENCY,
		cloneConcurrency: e.CLONE_CONCURRENCY,
		sweepHours: e.SWEEP_HOURS,
		workDir: e.WORK_DIR,
		clockOverrideMs: e.CLOCK_OVERRIDE ? Date.parse(e.CLOCK_OVERRIDE) : null
	};
}

let source: Env = process.env;
let cached: Config | undefined;

export function useEnv(env: Env): void {
	source = { ...process.env, ...env };
	cached = undefined;
}

export function config(): Config {
	cached ??= parseConfig(source);
	return cached;
}
