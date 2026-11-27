<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Privacy</title>
</svelte:head>

<main class="page">
	<p class="hunk"><a href="/">@@ {data.year} in code @@</a></p>
	<h1>Privacy</h1>

	<section aria-labelledby="read-h">
		<h2 id="read-h">Read</h2>
		<ul>
			<li><span class="sign">+</span>Only the repos you select on GitHub, with read-only access.</li>
			<li>
				<span class="sign">+</span>Each repo is shallow cloned back to the start of {data.year}, analysed, and the
				clone is deleted right after.
			</li>
			<li><span class="sign">+</span>Commit metadata: author, time, message and changed line counts per file.</li>
			<li><span class="sign">+</span>Your verified GitHub emails, to recognise your commits and to offer a release email.</li>
		</ul>
	</section>

	<section aria-labelledby="kept-h">
		<h2 id="kept-h">Kept</h2>
		<ul>
			<li><span class="sign">+</span>Your deck: totals, per-day counts and the highlights it shows you, never a raw commit list.</li>
			<li><span class="sign">+</span>Your GitHub login, name and avatar, and the email you chose for release mail.</li>
			<li><span class="sign">+</span>GitHub tokens, encrypted at rest.</li>
			<li><span class="sign">+</span>Push subscriptions for the devices you turn on.</li>
		</ul>
	</section>

	<section aria-labelledby="shared-h">
		<h2 id="shared-h">Shared</h2>
		<ul>
			<li>
				<span class="sign">+</span>Nothing, unless you turn on the public link, which shows totals including private
				work with private repo names, messages and file paths removed.
			</li>
			<li><span class="sign">+</span>Release email goes out through Resend and push through your browser's push service.</li>
		</ul>
	</section>

	<section aria-labelledby="delete-h">
		<h2 id="delete-h">Delete</h2>
		<ul>
			<li>
				<span class="lo">-</span><span>Delete account in <a href="/settings">settings</a> removes every row about you and
				revokes the app's access to your GitHub account.</span>
			</li>
			<li><span class="lo">-</span>Uninstalling the app on GitHub stops all reads, and your deck stays until you delete it.</li>
		</ul>
	</section>
</main>

<style>
	.page {
		--muted: rgba(240, 235, 223, 0.62);
		--faint: rgba(240, 235, 223, 0.1);
		max-width: 720px;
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
		margin-bottom: 8px;
	}
	ul {
		list-style: none;
		display: grid;
		gap: 10px;
	}
	li {
		display: grid;
		grid-template-columns: 2ch minmax(0, 1fr);
		gap: 12px;
		font-size: 16px;
		line-height: 1.45;
	}
	.sign,
	.lo {
		font: 700 15px/1.5 var(--mono);
		color: var(--add);
	}
	.lo {
		color: var(--rem);
	}
	a {
		color: var(--paper);
		text-underline-offset: 3px;
	}
	a:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
</style>
