/**
 * Release notifier entry point. The worker calls `releaseTick` every 15 s.
 * Owned by the notifications work: this stub only fixes the signature.
 */
import type { Db } from '../db/driver.ts';

export async function releaseTick(_db: Db, _nowMs: number): Promise<void> {}
