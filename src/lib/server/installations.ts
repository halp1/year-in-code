/**
 * Catches installs the app never heard about: GitHub did not redirect back to
 * the callback and no webhook arrived (always the case on localhost). Asks
 * GitHub directly and starts the first sync when an installation exists.
 */
import type { Db } from './db/driver.ts';
import type { GhInstallation } from './github/api.ts';
import { githubClientFor } from './github/index.ts';
import { enqueue, latestJob } from './jobs/queue.ts';
import type { UserRow } from './users.ts';

/** The user's own account installation if there is one, else the first. */
export function pickInstallation(installations: GhInstallation[], userId: number): number | null {
	const own = installations.find((i) => i.account?.id === userId);
	return (own ?? installations[0])?.id ?? null;
}

/** Returns true when an installation was found and a sync queued. */
export async function discoverInstallation(db: Db, user: UserRow, now: number): Promise<boolean> {
	if (user.installation_id !== null || user.needs_reauth) return false;
	let found: number | null;
	try {
		found = pickInstallation(await githubClientFor(db, user.id).installations(), user.id);
	} catch {
		return false;
	}
	if (found === null) return false;
	db.prepare('UPDATE users SET installation_id = ? WHERE id = ? AND installation_id IS NULL').run(found, user.id);
	const job = latestJob(db, user.id);
	if (!job || job.status === 'done' || job.status === 'failed') enqueue(db, user.id, 'initial', now);
	return true;
}
