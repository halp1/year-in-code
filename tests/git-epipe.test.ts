import { expect, test } from 'vitest';
import { runRaw } from '../src/lib/server/collect/git.ts';

test('git exiting before reading its stdin is a normal result, not a crash', async () => {
	// `git --version` never reads stdin, so writing 8 MB to it hits EPIPE.
	// Unhandled, that error kills the whole worker process.
	const crashed: unknown[] = [];
	const onError = (e: unknown) => crashed.push(e);
	process.on('uncaughtException', onError);
	try {
		const out = await runRaw(['--version'], { env: { PATH: process.env.PATH }, timeoutMs: 10_000, input: 'x'.repeat(8 * 1024 * 1024) });
		expect(out.toString()).toMatch(/^git version/);
		await new Promise((r) => setTimeout(r, 50));
		expect(crashed).toEqual([]);
	} finally {
		process.off('uncaughtException', onError);
	}
});
