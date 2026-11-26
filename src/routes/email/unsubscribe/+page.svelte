<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Unsubscribe</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="page">
	<p class="hunk">@@ email @@</p>
	{#if form?.done}
		<h1>Unsubscribed</h1>
		<p class="note"><a href="/">Home</a></p>
	{:else if data.token}
		<h1>Stop release email?</h1>
		<form method="POST" use:enhance>
			<input type="hidden" name="t" value={data.token} />
			<button>Unsubscribe</button>
		</form>
	{:else}
		<h1>Link expired</h1>
		<p class="note">Turn email off in <a href="/settings#email">settings</a>.</p>
	{/if}
</main>

<style>
	.page {
		max-width: 640px;
		margin: 0 auto;
		min-height: 100svh;
		display: flex;
		flex-direction: column;
		justify-content: center;
		padding: var(--pad);
	}
	.hunk {
		font: 500 13px/1 var(--mono);
		color: rgba(240, 235, 223, 0.62);
		margin-bottom: 20px;
	}
	h1 {
		font-family: var(--display);
		font-stretch: var(--display-stretch);
		font-weight: 800;
		font-size: clamp(48px, 10vw, 96px);
		line-height: 0.9;
		letter-spacing: -0.02em;
	}
	.note {
		margin-top: 20px;
		font-size: 16px;
		color: rgba(240, 235, 223, 0.62);
	}
	a {
		color: var(--paper);
		text-underline-offset: 3px;
	}
	button {
		margin-top: 32px;
		height: 48px;
		padding: 0 22px;
		border-radius: 10px;
		border: 0;
		background: var(--paper);
		color: var(--ink);
		font: 500 16px var(--body);
		cursor: pointer;
	}
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
</style>
