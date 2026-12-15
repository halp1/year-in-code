/**
 * Shares free disk in WORK_DIR between every clone in the worker process.
 * Each clone reserves its repo's GitHub size before starting, so parallel
 * clones cannot all pass the same free space check and fill the disk.
 */
import { mkdir, statfs } from 'node:fs/promises';

/** Left free for SQLite, logs and everything else on the host. */
export const KEEP_FREE_BYTES = 2 * 1024 ** 3;

export type Release = () => void;

export class DiskBudget {
	#reserved = 0;
	#inFlight = 0;
	#waiters = new Set<() => void>();
	private readonly free: () => Promise<number>;
	private readonly keepFree: number;

	constructor(free: () => Promise<number>, keepFree = KEEP_FREE_BYTES) {
		this.free = free;
		this.keepFree = keepFree;
	}

	/**
	 * Resolves once `bytes` fit, waiting for other clones to finish if needed.
	 * Resolves null when nothing else is in flight and it still does not fit.
	 */
	async acquire(bytes: number, signal?: AbortSignal): Promise<Release | null> {
		for (;;) {
			signal?.throwIfAborted();
			const available = (await this.free()) - this.#reserved - this.keepFree;
			if (bytes <= available) break;
			if (this.#inFlight === 0) return null;
			await this.#released(signal);
		}
		this.#reserved += bytes;
		this.#inFlight++;
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.#reserved -= bytes;
			this.#inFlight--;
			for (const wake of [...this.#waiters]) wake();
		};
	}

	#released(signal?: AbortSignal): Promise<void> {
		return new Promise((resolve, reject) => {
			const wake = () => {
				this.#waiters.delete(wake);
				signal?.removeEventListener('abort', abort);
				resolve();
			};
			const abort = () => {
				this.#waiters.delete(wake);
				reject(signal!.reason);
			};
			this.#waiters.add(wake);
			signal?.addEventListener('abort', abort, { once: true });
		});
	}
}

const budgets = new Map<string, DiskBudget>();

export function diskBudgetFor(workDir: string): DiskBudget {
	let budget = budgets.get(workDir);
	if (!budget) {
		budget = new DiskBudget(async () => {
			await mkdir(workDir, { recursive: true });
			const s = await statfs(workDir);
			return s.bavail * s.bsize;
		});
		budgets.set(workDir, budget);
	}
	return budget;
}
