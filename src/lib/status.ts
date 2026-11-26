/**
 * `/api/status` payload, shared by the server and the landing page. It never
 * carries deck numbers, and its shape is the same for every signed-in user.
 */
export type SyncState =
	| { state: 'no_installation' }
	| { state: 'needs_reauth' }
	| { state: 'queued' }
	| { state: 'syncing'; repos_total: number; repos_done: number; current: string | null }
	| { state: 'failed'; error: string }
	| { state: 'empty' }
	| { state: 'ready'; through_at: string };

export interface StatusPayload {
	sync: SyncState;
	/** Server time in ms, so the countdown can correct a wrong client clock. */
	now: number;
	release_at: number;
	released: boolean;
}
