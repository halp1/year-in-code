/**
 * Which commits belong to the user. Only emails count: verified GitHub emails,
 * both noreply forms and extra identities the user confirmed. A matching name
 * alone only makes the email a candidate for the user to confirm.
 */
import type { IdentityCandidate } from '../../deck/types.ts';

export interface Identity {
	id: number;
	login: string;
	name: string | null;
	verifiedEmails: string[];
	extraIdentities: string[];
}

export const MIN_CANDIDATE_COMMITS = 5;

export function identityMatcher(u: Identity): (email: string) => boolean {
	const login = u.login.toLowerCase();
	const emails = new Set(
		[
			...u.verifiedEmails,
			...u.extraIdentities,
			`${u.id}+${login}@users.noreply.github.com`,
			`${login}@users.noreply.github.com`
		].map((e) => e.trim().toLowerCase())
	);
	return (email) => emails.has(email.trim().toLowerCase());
}

/**
 * Author emails that are not matched but whose name is the user's login or
 * profile name, with at least MIN_CANDIDATE_COMMITS commits. Pass each commit
 * once (deduped by SHA) so forks do not inflate counts.
 */
export function findCandidates(commits: Iterable<{ name: string; email: string }>, u: Identity): IdentityCandidate[] {
	const isUser = identityMatcher(u);
	const names = new Set([u.login, u.name ?? ''].map((n) => n.trim().toLowerCase()).filter(Boolean));
	const byEmail = new Map<string, { names: Map<string, number>; commits: number }>();
	for (const c of commits) {
		const email = c.email.trim().toLowerCase();
		if (!email || isUser(email) || !names.has(c.name.trim().toLowerCase())) continue;
		let entry = byEmail.get(email);
		if (!entry) byEmail.set(email, (entry = { names: new Map(), commits: 0 }));
		entry.commits++;
		entry.names.set(c.name, (entry.names.get(c.name) ?? 0) + 1);
	}
	return [...byEmail]
		.filter(([, e]) => e.commits >= MIN_CANDIDATE_COMMITS)
		.map(([email, e]) => ({
			email,
			name: [...e.names].sort((a, b) => b[1] - a[1])[0][0],
			commits: e.commits
		}))
		.sort((a, b) => b.commits - a.commits || a.email.localeCompare(b.email));
}
