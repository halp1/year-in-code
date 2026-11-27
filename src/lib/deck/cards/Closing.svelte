<script lang="ts">
	import { dshort, fmt, list, plural, sum } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data, owner, go }: CardProps = $props();

	const t = $derived(data.totals);
	const tally = $derived(
		[
			[t.commits, t.commits === 1 ? 'commit' : 'commits'],
			[t.repos, t.repos === 1 ? 'repo' : 'repos'],
			(data.streak?.days ?? 0) >= 2 ? [data.streak!.days, 'day streak'] : [t.active_days, t.active_days === 1 ? 'active day' : 'active days'],
			t.late_night ? [t.late_night, 'after midnight'] : [t.files_touched, t.files_touched === 1 ? 'file' : 'files']
		] as [number, string][]
	);
	const others = $derived(
		Object.entries(data.excluded.other_author_commits)
			.filter(([, n]) => n > 0)
			.sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
	);
	const by = $derived(owner && data.identities.length ? ` by ${list(data.identities)}` : '');
	const through = $derived(data.through_at ? `${dshort(data.through_at.slice(0, 10))}, ${data.through_at.slice(0, 4)}` : '');
</script>

<div class="wrap">
	<div class="big title push rise">git push<br /><span class="hi">{data.year + 1}</span></div>
	<div class="tally rise" style:--i={1}>
		{#each tally as [n, label] (label)}<div><b>{fmt(n)}</b><span>{label}</span></div>{/each}
	</div>
	<details class="fine rise" style:--i={2}>
		<summary>How this was counted</summary>
		<ul>
			<li>Commits dated {data.year}{by}, from every branch, in repos where the app is installed.</li>
			{#if others.length}
				<li>
					Left out {plural(sum(others.map(([, n]) => n)), 'commit')} by other authors in {list(others.map(([r, n]) => `${r} (${fmt(n)})`))}.
				</li>
			{/if}
			{#if data.excluded.duplicate_commits}
				<li>{plural(data.excluded.duplicate_commits, 'rebased or cherry-picked duplicate')} counted once.</li>
			{/if}
			{#if owner && data.skipped.length}
				<li>Skipped {list(data.skipped.map((s) => `${s.repo} (${s.reason})`))}.</li>
			{/if}
			<li>Generated paths such as build output are kept out of the language mix.</li>
			{#if through}<li>History read through {through}.</li>{/if}
		</ul>
	</details>
	<button class="again rise" style:--i={3} type="button" onclick={() => go(0)}>Start over</button>
</div>

<style>
	.push {
		font-size: clamp(72px, min(16vw, 22vh), 220px);
	}
	.tally {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 24px;
		margin-top: 48px;
	}
	.tally div {
		border-top: 2px solid var(--fg);
		padding-top: 12px;
	}
	.tally b {
		display: block;
		font: 800 clamp(36px, 4.5vw, 64px) / 0.9 var(--display);
		font-stretch: var(--display-stretch);
		font-variant-numeric: tabular-nums;
	}
	.tally span {
		display: block;
		margin-top: 8px;
		font-size: 14px;
		color: var(--muted);
	}
	.fine {
		margin-top: 40px;
		font: 500 12px/1.6 var(--mono);
		color: var(--muted);
		max-width: 90ch;
		overflow-wrap: anywhere;
	}
	.fine summary {
		cursor: pointer;
		color: var(--fg);
		margin-bottom: 8px;
	}
	.fine li {
		margin-left: 2ch;
	}
	@media (max-width: 860px) {
		.tally {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 640px) {
		.tally {
			margin-top: 32px;
			gap: 20px;
		}
	}
	@media (max-height: 760px) {
		.tally {
			margin-top: 24px;
		}
		.fine {
			margin-top: 24px;
		}
	}
</style>
