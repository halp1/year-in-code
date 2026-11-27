<script lang="ts">
	import Deck from '$lib/deck/Deck.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const sync = $derived(data.sync);
</script>

<svelte:head>
	<title>Your {data.data?.year ?? ''} in code</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if data.data}
	<Deck data={data.data} owner={data.owner} login={data.login} reposUrl={data.reposUrl} />
{:else}
	<main class="wait">
		<p class="hunk">@@ in code @@</p>
		{#if sync?.state === 'syncing'}
			<h1>Reading your repos</h1>
			{#if sync.repos_total}<p class="mono">{sync.repos_done} / {sync.repos_total}</p>{/if}
		{:else if sync?.state === 'queued'}
			<h1>Your deck is queued</h1>
		{:else if sync?.state === 'failed'}
			<h1>The last sync failed</h1>
		{:else if sync?.state === 'needs_reauth'}
			<h1>Reconnect GitHub to build your deck</h1>
		{:else}
			<h1>No repos selected yet</h1>
			<a class="btn" href={data.reposUrl}>Choose repos on GitHub</a>
		{/if}
		<a class="home" href="/">Home</a>
	</main>
{/if}

<style>
	.wait {
		min-height: 100svh;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: flex-start;
		gap: 20px;
		padding: var(--pad);
	}
	.hunk,
	.mono,
	.home {
		font: 500 13px var(--mono);
		color: rgba(240, 235, 223, 0.62);
	}
	h1 {
		font: 800 clamp(48px, 10vw, 120px) / 0.9 var(--display);
		font-stretch: var(--display-stretch);
		letter-spacing: -0.02em;
		max-width: 12ch;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		height: 44px;
		padding: 0 20px;
		border-radius: 10px;
		background: var(--paper);
		color: var(--ink);
		font: 500 15px var(--body);
		text-decoration: none;
	}
	.home {
		color: var(--paper);
	}
</style>
