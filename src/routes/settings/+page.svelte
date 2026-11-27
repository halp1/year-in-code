<script lang="ts">
	import { enhance } from '$app/forms';
	import PushToggle from '$lib/components/PushToggle.svelte';
	import Switch from '$lib/components/Switch.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let confirmDelete = $state(false);
	let pushAvailable = $state(false);

	const refreshLeft = $derived(data.refreshAt === null ? 0 : Math.max(0, data.refreshAt - data.now));
	const waitFor = (s: number) => (s >= 3600 ? `${Math.ceil(s / 3600)} h` : `${Math.max(1, Math.ceil(s / 60))} min`);
</script>

<svelte:head>
	<title>Settings</title>
</svelte:head>

<main class="page">
	<p class="hunk"><a href="/">@@ <b>{data.login}</b> @@</a></p>
	<h1>Settings</h1>

	<section aria-labelledby="share-h">
		<h2 id="share-h">Share</h2>
		<form method="POST" action="?/share" use:enhance>
			<input type="hidden" name="on" value={data.share ? '0' : '1'} />
			<Switch type="submit" label="Public link" on={data.share} />
		</form>
		{#if data.share}
			<p class="mono"><a href="/u/{data.login}">{data.shareUrl}</a></p>
		{/if}
		<p class="note">Totals include private work, with private repo names and messages hidden.</p>
	</section>

	<section id="email" aria-labelledby="email-h">
		<h2 id="email-h">Release email</h2>
		{#if data.verifiedEmails.length === 0}
			<p class="note">Your GitHub account has no verified email.</p>
		{:else}
			<form method="POST" action="?/email" use:enhance class="choices">
				{#each data.verifiedEmails as address (address)}
					<button class="choice" name="email" value={address} aria-pressed={data.emailOn && data.email === address}>
						<span class="dot" aria-hidden="true"></span>{address}
					</button>
				{/each}
				<button class="choice" name="email" value="" aria-pressed={!data.emailOn}>
					<span class="dot" aria-hidden="true"></span>No email
				</button>
			</form>
			{#if form?.email}<p class="error" role="alert">{form.email}</p>{/if}
		{/if}
	</section>

	<section aria-labelledby="push-h" hidden={!pushAvailable}>
		<h2 id="push-h">Push at release</h2>
		<PushToggle onavailable={(v) => (pushAvailable = v)} />
	</section>

	{#if data.candidates.length || data.confirmedIdentities.length}
		<section aria-labelledby="ids-h">
			<h2 id="ids-h">Also me</h2>
			<ul class="list">
				{#each data.confirmedIdentities as email (email)}
					<li><span class="sign hi">+</span><span class="mono">{email}</span></li>
				{/each}
				{#each data.candidates as c (c.email)}
					<li>
						<span class="sign">?</span>
						<span class="mono">{c.name} &lt;{c.email}&gt;<small>{c.commits} commits</small></span>
						<form method="POST" action="?/identity" use:enhance>
							<input type="hidden" name="email" value={c.email} />
							<button class="small">Count these</button>
						</form>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section aria-labelledby="repos-h">
		<h2 id="repos-h">Repos</h2>
		<div class="actions">
			<a class="small" href={data.reposHref}>Choose repos on GitHub</a>
			{#if data.released}
				{#if refreshLeft > 0}
					<span class="note inline">Refresh again in {waitFor(refreshLeft)}</span>
				{:else}
					<form method="POST" action="?/refresh" use:enhance>
						<button class="small">Refresh deck</button>
					</form>
				{/if}
				{#if form?.refresh}<span class="error" role="alert">{form.refresh}</span>{/if}
			{/if}
		</div>
	</section>

	<section aria-labelledby="account-h">
		<h2 id="account-h">Account</h2>
		<div class="actions">
			<form method="POST" action="/auth/logout">
				<button class="small">Sign out</button>
			</form>
			{#if !confirmDelete}
				<button class="small danger" onclick={() => (confirmDelete = true)}>Delete account</button>
			{:else}
				<form method="POST" action="?/delete">
					<button class="small danger solid">Delete my deck and data</button>
				</form>
				<button class="small" onclick={() => (confirmDelete = false)}>Cancel</button>
			{/if}
		</div>
	</section>
</main>

<style>
	.page {
		--muted: rgba(240, 235, 223, 0.62);
		--faint: rgba(240, 235, 223, 0.1);
		max-width: 640px;
		margin: 0 auto;
		padding: calc(var(--pad) + 8px) var(--pad) calc(var(--pad) + 24px);
	}
	.hunk {
		font: 500 13px/1 var(--mono);
		margin-bottom: 20px;
	}
	.hunk a {
		color: var(--muted);
		text-decoration: none;
	}
	.hunk b {
		font-weight: 500;
		color: var(--add);
	}
	h1 {
		font-family: var(--display);
		font-stretch: var(--display-stretch);
		font-weight: 800;
		font-size: clamp(56px, 12vw, 120px);
		line-height: 0.88;
		letter-spacing: -0.02em;
		margin-bottom: 40px;
	}
	section {
		padding: 16px 0 20px;
		border-top: 1px solid var(--faint);
	}
	h2 {
		font: 500 12px var(--mono);
		color: var(--muted);
		margin-bottom: 4px;
	}
	.mono {
		font: 500 14px var(--mono);
		overflow-wrap: anywhere;
	}
	.mono a {
		color: var(--add);
		text-underline-offset: 3px;
	}
	.note {
		margin-top: 8px;
		font-size: 14px;
		line-height: 1.45;
		color: var(--muted);
		max-width: 48ch;
	}
	.note.inline {
		margin: 0;
	}
	.error {
		margin-top: 8px;
		font-size: 14px;
		color: var(--rem);
	}
	.choices {
		display: grid;
	}
	.choice {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 44px;
		border: 0;
		background: none;
		color: inherit;
		font: 500 14px var(--mono);
		text-align: left;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	.dot {
		flex: none;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 1px solid var(--muted);
	}
	.choice[aria-pressed='true'] .dot {
		border-color: var(--add);
		background: radial-gradient(var(--add) 0 4px, transparent 5px);
	}
	.list {
		list-style: none;
	}
	.list li {
		display: grid;
		grid-template-columns: 2ch minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		padding: 8px 0;
	}
	.list small {
		margin-left: 8px;
		color: var(--muted);
		font-size: 12px;
	}
	.sign {
		font: 700 14px var(--mono);
		color: var(--muted);
	}
	.sign.hi {
		color: var(--add);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
		margin-top: 8px;
	}
	.small {
		display: inline-flex;
		align-items: center;
		height: 40px;
		padding: 0 16px;
		border-radius: 10px;
		border: 1px solid currentColor;
		background: transparent;
		color: var(--paper);
		font: 500 14px var(--body);
		text-decoration: none;
		cursor: pointer;
	}
	.danger {
		color: var(--rem);
	}
	.danger.solid {
		background: var(--rem);
		border-color: var(--rem);
		color: var(--ink);
	}
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
</style>
