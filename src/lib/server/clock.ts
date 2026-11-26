/**
 * The only source of "now" for release decisions. CLOCK_OVERRIDE (dev only)
 * sets the time at boot and the clock then runs forward in real time, so a
 * value a minute before RELEASE_AT shows the flip.
 */
import { config } from './config.ts';

let offsetMs: number | undefined;

export function nowMs(): number {
	if (offsetMs === undefined) {
		const override = config().clockOverrideMs;
		offsetMs = override === null ? 0 : override - Date.now();
	}
	return Date.now() + offsetMs;
}

export function nowSec(): number {
	return Math.floor(nowMs() / 1000);
}
