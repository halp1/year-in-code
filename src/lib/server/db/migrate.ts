/**
 * Migrations are numbered .sql files applied in filename order, tracked with
 * PRAGMA user_version. The whole contract is "file N has run iff
 * user_version >= N", so re-running is a no-op.
 *
 * The files live in the repo root `migrations/`. Module-relative resolution
 * works under `node scripts/*.ts`, vitest and `vite dev`. The adapter-node
 * bundle moves this module into build/server/chunks, so cwd is the fallback,
 * and the Docker image ships `migrations/` next to `build/`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './driver.ts';

function resolveMigrationsDir(): string {
	const override = process.env.MIGRATIONS_DIR?.trim();
	if (override) return resolve(override);

	const candidates = [
		join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'migrations'),
		join(process.cwd(), 'migrations')
	];
	const found = candidates.find((dir) => existsSync(dir));
	if (found) return found;
	throw new Error(
		`Could not find the migrations directory. Looked in:\n${candidates.map((c) => `  ${c}`).join('\n')}\nSet MIGRATIONS_DIR if they live somewhere else.`
	);
}

export interface Migration {
	version: number;
	name: string;
	sql: string;
}

export function loadMigrations(dir: string = resolveMigrationsDir()): Migration[] {
	return readdirSync(dir)
		.filter((f) => f.endsWith('.sql'))
		.sort()
		.map((name) => {
			const match = /^(\d+)_/.exec(name);
			if (!match) throw new Error(`Migration "${name}" must start with a number, e.g. 0001_init.sql`);
			return { version: Number(match[1]), name, sql: readFileSync(join(dir, name), 'utf8') };
		});
}

export interface MigrateResult {
	from: number;
	to: number;
	applied: string[];
}

export function migrate(db: Db, migrations: Migration[] = loadMigrations()): MigrateResult {
	const from = db.pragma<number>('user_version');
	const applied: string[] = [];

	for (const [i, m] of migrations.entries()) {
		if (m.version !== i + 1) {
			throw new Error(`Migration versions must be contiguous from 1; expected ${i + 1}, got ${m.version} (${m.name})`);
		}
	}

	for (const m of migrations) {
		if (m.version <= from) continue;
		// user_version is bumped in the same transaction, so a crash can never
		// leave a half-applied schema.
		db.transaction(() => {
			db.exec(m.sql);
			db.exec(`PRAGMA user_version = ${m.version}`);
		});
		applied.push(m.name);
	}
	return { from, to: db.pragma<number>('user_version'), applied };
}
