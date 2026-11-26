/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/// <reference types="@sveltejs/kit" />

const sw = self as unknown as ServiceWorkerGlobalScope;

interface PushMessage {
	title?: string;
	body?: string;
	url?: string;
}

function sameOriginPath(url: unknown): string {
	if (typeof url !== 'string') return '/deck';
	try {
		const u = new URL(url, sw.location.origin);
		return u.origin === sw.location.origin ? u.pathname + u.search : '/deck';
	} catch {
		return '/deck';
	}
}

sw.addEventListener('install', () => sw.skipWaiting());
sw.addEventListener('activate', (event) => event.waitUntil(sw.clients.claim()));

sw.addEventListener('push', (event) => {
	let msg: PushMessage = {};
	try {
		msg = event.data?.json() ?? {};
	} catch {
		msg = { body: event.data?.text() };
	}
	event.waitUntil(
		sw.registration.showNotification(msg.title ?? '2026 in code', {
			body: msg.body ?? '',
			icon: '/icons/icon-192.png',
			badge: '/icons/icon-192.png',
			tag: 'release',
			data: { url: sameOriginPath(msg.url) }
		})
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const path = sameOriginPath(event.notification.data?.url);
	event.waitUntil(
		(async () => {
			const target = new URL(path, sw.location.origin).href;
			const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const existing = windows.find((w) => w.url === target) ?? windows[0];
			if (existing) {
				await existing.focus();
				if (existing.url !== target) await existing.navigate(target);
				return;
			}
			await sw.clients.openWindow(target);
		})()
	);
});
