export const ET = 'America/New_York';

/** `timeZone` undefined means the viewer's own zone. */
export function formatMoment(ms: number, timeZone: string | undefined): string {
	return new Intl.DateTimeFormat('en-US', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZone
	}).format(ms);
}

export function formatClock(ms: number, timeZone: string | undefined): string {
	return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(ms);
}

export function viewerZone(): string | undefined {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone;
	} catch {
		return undefined;
	}
}
