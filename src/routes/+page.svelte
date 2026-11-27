<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Countdown from '$lib/components/Countdown.svelte';
	import PushToggle from '$lib/components/PushToggle.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import type { StatusPayload } from '$lib/status';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let status = $derived(data.account?.status ?? null);
	const sync = $derived(status?.sync ?? null);
	const waiting = $derived(sync?.state === 'no_installation');
	const active = $derived(waiting || sync?.state === 'queued' || sync?.state === 'syncing');

	$effect(() => {
		if (!active) return;
		let stopped = false;
		const timer = setInterval(async () => {
			try {
				const res = await fetch('/api/status', { headers: { accept: 'application/json' } });
				if (stopped) return;
				if (res.status === 401) return invalidateAll();
				if (!res.ok) return;
				const next = (await res.json()) as StatusPayload;
				const installed = waiting && next.sync.state !== 'no_installation';
				status = next;
				if (installed || next.released !== data.released) await invalidateAll();
			} catch {
				// Offline for a moment. The next tick tries again.
			}
		}, waiting ? 5000 : 2000);
		return () => {
			stopped = true;
			clearInterval(timer);
		};
	});

	const through = (iso: string) =>
		new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(Date.parse(iso));
</script>

<svelte:head>
	<title>{data.year} in code</title>
	<meta name="description" content="Your year of commits, read from your GitHub history." />
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
</svelte:head>

<main class="card">
	<div class="wrap">
		<p class="hunk">@@ -{data.year - 1} <b>+{data.year}</b> @@</p>
		<h1 class="title">{data.year}<br />in code</h1>

		{#if !data.released}
			<section class="count" aria-label="Release">
				<Countdown now={data.now} releaseAt={data.releaseAt} onzero={() => invalidateAll()} />
			</section>
		{/if}

		{#if !data.account}
			<a class="button" href="/auth/github" data-sveltekit-reload>Connect GitHub</a>
		{:else}
			{@const account = data.account}
			{#if data.released}
				<a class="button" href="/deck">Open your deck</a>
			{/if}

			<section class="panel" aria-label="Your deck">
				{#if sync}
					<div class="row" aria-live="polite">
						{#if sync.state === 'syncing'}
							<span class="sign hi">~</span>
							<span>Reading repos <span class="num">{sync.repos_done}/{sync.repos_total || '?'}</span></span>
							{#if sync.current}<span class="aside">{sync.current}</span>{/if}
						{:else if sync.state === 'queued'}
							<span class="sign hi">~</span>
							<span>Waiting for a worker</span>
						{:else if sync.state === 'ready'}
							<span class="sign hi">+</span>
							<span>Deck ready</span>
							<span class="aside">synced {through(sync.through_at)}</span>
						{:else if sync.state === 'empty'}
							<span class="sign lo">-</span>
							<span>No commits this year in the repos you picked</span>
							<a class="aside link" href={account.reposHref}>Choose repos</a>
						{:else if sync.state === 'no_installation'}
							<span class="sign lo">-</span>
							<span>No repos selected</span>
							<a class="aside link" href={account.reposHref}>Choose repos</a>
						{:else if sync.state === 'needs_reauth'}
							<span class="sign lo">-</span>
							<span>GitHub access expired</span>
							<a class="aside link" href="/auth/github" data-sveltekit-reload>Reconnect</a>
						{:else if sync.state === 'failed'}
							<span class="sign lo">-</span>
							<span>Sync failed</span>
							<form method="POST" action="?/retry" use:enhance class="aside">
								<button class="link">Retry</button>
							</form>
						{/if}
					</div>
					{#if sync.state === 'syncing' && sync.repos_total > 0}
						<div class="meter" role="progressbar" aria-label="Repos read" aria-valuemin={0} aria-valuemax={sync.repos_total} aria-valuenow={sync.repos_done}>
							<b style:transform="scaleX({sync.repos_done / sync.repos_total})"></b>
						</div>
					{/if}
				{/if}

				{#if !data.released}
					<div class="notify" role="group" aria-label="Tell me at release">
						<h2>At release</h2>
						{#if account.email}
							<form method="POST" action="?/email" use:enhance>
								<input type="hidden" name="on" value={account.email.on ? '0' : '1'} />
								<Switch type="submit" label="Email" detail={account.email.address} on={account.email.on} />
							</form>
						{:else}
							<a class="row-link" href="/settings#email">Email <span aria-hidden="true">→</span></a>
						{/if}
						<PushToggle />
					</div>
				{/if}

				<nav class="links" aria-label="Account">
					<a href={account.reposHref}>Choose repos on GitHub</a>
					<a href="/settings">Settings</a>
				</nav>
			</section>
		{/if}

		<footer><a href="/privacy">Privacy</a></footer>
	</div>
</main>

<style>
	.card {
		--muted: rgba(240, 235, 223, 0.62);
		--faint: rgba(240, 235, 223, 0.1);
		min-height: 100svh;
		padding: calc(var(--pad) + 16px) var(--pad) calc(var(--pad) + 8px);
		display: flex;
		flex-direction: column;
		justify-content: center;
	}
	.wrap {
		width: 100%;
		max-width: 1240px;
		margin: 0 auto;
	}
	.hunk {
		font: 500 13px/1 var(--mono);
		color: var(--muted);
		margin-bottom: 20px;
	}
	.hunk b {
		font-weight: 500;
		color: var(--add);
	}
	.title {
		font-family: var(--display);
		font-stretch: var(--display-stretch);
		font-weight: 800;
		font-size: clamp(72px, min(16vw, 20vh), 200px);
		line-height: 0.84;
		letter-spacing: -0.02em;
	}
	.count {
		margin-top: clamp(32px, 6vh, 64px);
	}
	.button {
		margin-top: 40px;
		display: inline-flex;
		align-items: center;
		height: 48px;
		padding: 0 22px;
		border-radius: 10px;
		background: var(--paper);
		color: var(--ink);
		font: 500 16px var(--body);
		text-decoration: none;
		transition: transform 0.15s var(--ease);
	}
	.button:active {
		transform: scale(0.98);
	}
	.button:focus-visible,
	a:focus-visible,
	.link:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
	.panel {
		margin-top: 40px;
		max-width: 560px;
		font: 500 15px var(--mono);
	}
	.row {
		display: grid;
		grid-template-columns: 2ch auto minmax(0, 1fr);
		gap: 12px;
		align-items: baseline;
		padding: 10px 0;
		border-top: 1px solid var(--faint);
	}
	.sign {
		font-weight: 700;
	}
	.hi {
		color: var(--add);
	}
	.lo {
		color: var(--rem);
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.aside {
		justify-self: end;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 13px;
	}
	.link {
		color: var(--paper);
		background: none;
		border: 0;
		font: inherit;
		font-size: 13px;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.meter {
		height: 3px;
		border-radius: 2px;
		background: var(--faint);
		overflow: hidden;
	}
	.meter b {
		display: block;
		height: 100%;
		background: var(--add);
		transform-origin: left;
		transition: transform 0.6s var(--ease);
	}
	.notify {
		margin-top: 24px;
		border-top: 1px solid var(--faint);
	}
	h2 {
		padding-top: 12px;
		font: 500 12px var(--mono);
		color: var(--muted);
	}
	.row-link {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 44px;
		color: inherit;
		text-decoration: none;
	}
	.row-link span {
		color: var(--muted);
	}
	.links {
		margin-top: 24px;
		padding-top: 16px;
		border-top: 1px solid var(--faint);
		display: flex;
		flex-wrap: wrap;
		gap: 8px 24px;
		font-size: 13px;
	}
	.links a,
	footer a {
		color: var(--muted);
		text-underline-offset: 3px;
	}
	.links a:hover,
	footer a:hover {
		color: var(--paper);
	}
	footer {
		margin-top: 48px;
		font: 500 12px var(--mono);
	}
	@media (max-width: 640px) {
		.card {
			padding-top: 56px;
			justify-content: flex-start;
		}
		.hunk {
			margin-bottom: 12px;
		}
		.title {
			font-size: clamp(64px, 22vw, 120px);
		}
		.row {
			grid-template-columns: 2ch minmax(0, 1fr);
		}
		.row .aside {
			grid-column: 2;
			justify-self: start;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.meter b,
		.button {
			transition: none;
		}
	}
</style>
