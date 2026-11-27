<script lang="ts">
	import { fmt, plural } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();
	const t = $derived(data.totals);
</script>

<div class="wrap">
	<div class="big rise"><span data-count={t.commits}>{fmt(t.commits)}</span></div>
	<p class="lede rise" style:--i={1}>
		{t.commits === 1 ? 'commit' : 'commits'} across {plural(t.repos, 'repo')} on {plural(t.active_days, 'day')}
	</p>
	<div class="gutter rise" style:--i={2}>
		<div><span class="hi">+</span><span class="hi">{fmt(t.add)}</span><span>lines added</span></div>
		<div><span class="lo">-</span><span class="lo">{fmt(t.rem)}</span><span>lines removed</span></div>
		{#if t.code_add > 0}
			<div><span class="hi">+</span><span>{fmt(t.code_add)}</span><span>of them in source code</span></div>
		{/if}
		<div><span></span><span>{fmt(t.files_touched)}</span><span>{t.files_touched === 1 ? 'file' : 'files'} touched</span></div>
	</div>
</div>

<style>
	.gutter {
		margin-top: 40px;
		display: grid;
		gap: 4px;
		font-family: var(--mono);
		font-size: clamp(15px, 1.7vw, 22px);
	}
	.gutter div {
		display: grid;
		grid-template-columns: 2ch minmax(0, 12ch) minmax(0, 1fr);
		gap: 12px;
		padding: 8px 0;
		border-top: 1px solid var(--faint);
		align-items: baseline;
	}
	.gutter span:nth-child(2) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.gutter span:last-child {
		color: var(--muted);
		font-family: var(--body);
		font-size: 0.85em;
	}
	@media (max-width: 640px) {
		.gutter {
			margin-top: 28px;
		}
		.gutter div {
			grid-template-columns: 1.5ch minmax(0, 10ch) minmax(0, 1fr);
			gap: 10px;
		}
	}
</style>
