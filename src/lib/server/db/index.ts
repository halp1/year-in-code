/**
 * Process-wide database handle. Synchronous, cheap and shared, so it is a
 * module singleton rather than something hung off `event.locals`.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { type Db, openDatabase } from './driver.ts';
import { migrate } from './migrate.ts';

export type { Db, Statement, SqlParam } from './driver.ts';

export function resolveDatabasePath(): string {
	const configured = process.env.DATABASE_PATH?.trim();
	return configured ? resolve(configured) : join(process.cwd(), 'data', 'in-code.db');
}

let handle: Db | undefined;

export function getDb(): Db {
	if (!handle) {
		const path = resolveDatabasePath();
		mkdirSync(dirname(path), { recursive: true });
		handle = openDatabase(path);
		migrate(handle);
	}
	return handle;
}

/** Tests and CLIs: a fully migrated in-memory database. */
export function createMemoryDb(): Db {
	const db = openDatabase(':memory:');
	migrate(db);
	return db;
}

/** Tests: a migrated database in a file, so two handles can share it. */
export function openMigratedFile(path: string): Db {
	const db = openDatabase(path);
	migrate(db);
	return db;
}

export function closeDb(): void {
	handle?.close();
	handle = undefined;
}
