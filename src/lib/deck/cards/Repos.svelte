<script lang="ts">
	import { fmt, plural } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();
	const repos = $derived(data.repos);
	const top = $derived(repos[0]);
	const second = $derived(repos[1]);
</script>

<div class="wrap split">
	<div>
		<div class="big word rise">{top.repo}</div>
		{#if repos.length === 1}
			<p class="lede rise" style:--i={1}>got all {plural(top.commits, 'commit')}</p>
		{:else}
			<p class="lede rise" style:--i={1}>{plural(top.commits, 'commit')}, your most committed repo</p>
			<p class="note rise" style:--i={2}>
				{second.repo} came second with {fmt(second.commits)}.
				{#if repos.length > 2}{fmt(repos.length)} repos got at least one commit.{/if}
			</p>
		{/if}
	</div>
	{#if repos.length > 1}
		<ol class="rank rise" style:--i={2}>
			{#each repos.slice(0, 10) as r, i (r.repo)}
				<li>
					<span class="k">{i + 1}</span>
					<span class="name">{r.repo}{#if r.top_lang}<small>{r.top_lang}</small>{/if}</span>
					<span class="track"><b class:top={i === 0} style:--w={(r.commits / top.commits).toFixed(3)} style:--i={i}></b></span>
					<span class="n">{fmt(r.commits)}</span>
				</li>
			{/each}
		</ol>
	{:else if top.top_lang}
		<p class="solo rise" style:--i={2}>
			<span>{top.top_lang}</span>
			<span class="hi">+{fmt(top.add)}</span>
			<span class="lo">-{fmt(top.rem)}</span>
		</p>
	{/if}
</div>

<style>
	.solo {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 24px;
		font: 500 clamp(15px, 1.7vw, 22px) var(--mono);
		border-top: 1px solid var(--faint);
		padding-top: 12px;
	}
</style>
