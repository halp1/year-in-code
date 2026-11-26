/** Release email through the Resend batch API. */

export interface EmailMessage {
	to: string;
	subject: string;
	text: string;
	html: string;
	headers: Record<string, string>;
}

/** Sends up to 100 messages in one call. Resolves true when the provider accepted the batch. */
export type EmailSender = (messages: EmailMessage[]) => Promise<boolean>;

export function resendBatchSender(opts: { apiKey: string; from: string }, fetchImpl: typeof fetch = fetch): EmailSender {
	return async (messages) => {
		const res = await fetchImpl('https://api.resend.com/emails/batch', {
			method: 'POST',
			headers: { authorization: `Bearer ${opts.apiKey}`, 'content-type': 'application/json' },
			body: JSON.stringify(messages.map((m) => ({ from: opts.from, ...m, to: [m.to] }))),
			signal: AbortSignal.timeout(30_000)
		});
		if (!res.ok) console.error('resend batch returned', res.status, (await res.text().catch(() => '')).slice(0, 300));
		return res.ok;
	};
}
