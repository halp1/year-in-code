/**
 * The release gate. These are the only functions that decide who sees a deck.
 * The admin allowlist is consulted here and nowhere else, and only booleans
 * about "can view" leave this module, never "is admin".
 */
import { config } from './config.ts';

export interface Viewer {
	id: number;
}

export interface ShareOwner {
	id: number;
	share_enabled: number | boolean;
}

export interface Gate {
	released(now: number): boolean;
	canViewOwnDeck(viewer: Viewer | null, now: number): boolean;
	canViewShare(viewer: Viewer | null, owner: ShareOwner, now: number): boolean;
}

export function makeGate(opts: { releaseAtMs: number; adminIds: ReadonlySet<number> }): Gate {
	const released = (now: number) => now >= opts.releaseAtMs;
	const privileged = (viewer: Viewer | null) => viewer !== null && opts.adminIds.has(viewer.id);
	return {
		released,
		canViewOwnDeck: (viewer, now) => viewer !== null && (released(now) || privileged(viewer)),
		canViewShare: (viewer, owner, now) => {
			if (released(now)) return Boolean(owner.share_enabled);
			return privileged(viewer) && viewer!.id === owner.id;
		}
	};
}

let cached: Gate | undefined;

export function gate(): Gate {
	if (!cached) {
		const c = config();
		cached = makeGate({ releaseAtMs: c.releaseAtMs, adminIds: c.adminIds });
	}
	return cached;
}
