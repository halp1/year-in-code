import { config } from '$lib/server/config';
import { installUrl } from '$lib/server/github';
import type { UserRow } from '$lib/server/users';

/** Where the user picks which repos the app can read. */
export function reposHref(user: Pick<UserRow, 'installation_id'>): string {
	if (user.installation_id === null) return installUrl();
	return `${config().github.webBase}/settings/installations/${user.installation_id}`;
}
