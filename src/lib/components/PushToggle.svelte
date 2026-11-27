<script lang="ts">
	import { onMount } from 'svelte';
	import { dev } from '$app/environment';
	import { env } from '$env/dynamic/public';
	import Switch from './Switch.svelte';

	type Mode = 'loading' | 'unsupported' | 'install' | 'blocked' | 'ready';

	interface Props {
		/** Called once it is known whether this browser can offer push at all. */
		onavailable?: (available: boolean) => void;
	}
	let { onavailable }: Props = $props();

	let mode = $state<Mode>('loading');
	let on = $state(false);
	let busy = $state(false);
	let failed = $state(false);
	let registration: ServiceWorkerRegistration | null = null;

	const key = env.PUBLIC_VAPID_PUBLIC_KEY;

	function isIos(): boolean {
		return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	}

	function standalone(): boolean {
		return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
	}

	function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
		const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
		const raw = atob(b64);
		const out = new Uint8Array(new ArrayBuffer(raw.length));
		for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
		return out;
	}

	async function send(method: 'POST' | 'DELETE', body: unknown): Promise<boolean> {
		const res = await fetch('/api/push', {
			method,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		return res.ok;
	}

	$effect(() => {
		if (mode !== 'loading') onavailable?.(mode !== 'unsupported');
	});

	onMount(async () => {
		if (!key) {
			mode = 'unsupported';
			return;
		}
		if (isIos() && !standalone()) {
			mode = 'install';
			return;
		}
		if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
			mode = 'unsupported';
			return;
		}
		try {
			registration = await navigator.serviceWorker.register('/service-worker.js', { type: dev ? 'module' : 'classic' });
			const existing = await registration.pushManager.getSubscription();
			on = existing !== null && Notification.permission === 'granted';
			// Re-sync in case the server dropped it, e.g. after a reconnect.
			if (existing && on) await send('POST', existing.toJSON());
			mode = Notification.permission === 'denied' ? 'blocked' : 'ready';
		} catch {
			mode = 'unsupported';
		}
	});

	async function toggle() {
		if (!registration || !key || busy) return;
		busy = true;
		failed = false;
		try {
			if (on) {
				const sub = await registration.pushManager.getSubscription();
				if (sub) {
					await send('DELETE', { endpoint: sub.endpoint });
					await sub.unsubscribe();
				}
				on = false;
			} else {
				const permission = await Notification.requestPermission();
				if (permission !== 'granted') {
					mode = permission === 'denied' ? 'blocked' : 'ready';
					return;
				}
				const sub =
					(await registration.pushManager.getSubscription()) ??
					(await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
				if (!(await send('POST', sub.toJSON()))) throw new Error('subscribe failed');
				on = true;
			}
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

{#if key && mode !== 'unsupported'}
	<div class="push">
		<Switch
			label="Push"
			{on}
			detail={failed ? 'Something went wrong, try again' : null}
			disabled={mode !== 'ready' || busy}
			onclick={toggle}
		/>
		{#if mode === 'install'}
			<p class="hint">On iPhone and iPad, tap Share then Add to Home Screen, and turn this on from the Home Screen app.</p>
		{:else if mode === 'blocked'}
			<p class="hint">Notifications are blocked for this site in your browser settings.</p>
		{/if}
	</div>
{/if}

<style>
	.hint {
		margin: 0 0 8px;
		font-size: 14px;
		line-height: 1.45;
		color: var(--muted);
		max-width: 44ch;
	}
</style>
