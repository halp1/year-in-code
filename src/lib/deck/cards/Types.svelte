<script lang="ts">
	import { MONTHS, MONTHS_LONG, fmt, pct, sum, typeCounts, typeMonths } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const tm = $derived(typeMonths(data));
	const last = $derived(tm.last!);
	const anyConv = $derived(sum(tm.months.map((m) => m.conventional)) > 0);
	const share = $derived(
		anyConv ? pct(last.conventional, last.total) : pct(sum(tm.months.map((m) => m.conventional)), data.totals.commits)
	);
	const before = $derived(tm.before);
	const counts = $derived(typeCounts(data));
</script>

<div class="wrap split">
	<div>
		<div class="big rise"><span data-count={share}>{share}</span>%</div>
		{#if anyConv}
			<p class="lede rise" style:--i={1}>of {MONTHS_LONG[last.month - 1]} commits started with feat, fix or friends</p>
		{:else}
			<p class="lede rise" style:--i={1}>of your commits started with feat, fix or friends</p>
		{/if}
		{#if before}
			<p class="note rise" style:--i={2}>
				{before.from === before.to ? `In ${MONTHS_LONG[before.from - 1]}` : `From ${MONTHS_LONG[before.from - 1]} to ${MONTHS_LONG[before.to - 1]}`}
				that was 0 of {fmt(before.total)}.
			</p>
		{/if}
	</div>
	<div class="rise" style:--i={2}>
		<div class="months-share" style:--m={tm.months.length}>
			{#each tm.months as m, i (m.month)}
				<div>
					<span class="col" title="{MONTHS[m.month - 1]}: {m.conventional} of {m.total}"
						><b class="grow" style:height="{pct(m.conventional, m.total)}%" style:--i={i}></b></span
					>{MONTHS[m.month - 1][0]}
				</div>
			{/each}
		</div>
		<div class="pills">
			{#each counts as [t, n] (t)}<span>{t === 'freeform' ? 'no prefix' : t}<b>{fmt(n)}</b></span>{/each}
		</div>
	</div>
</div>

<style>
	.months-share {
		display: grid;
		grid-template-columns: repeat(var(--m), 1fr);
		gap: clamp(4px, 1vw, 12px);
		align-items: end;
	}
	.months-share div {
		display: grid;
		gap: 8px;
		justify-items: center;
		font: 500 11px var(--mono);
		color: var(--muted);
	}
	.col {
		width: 100%;
		height: clamp(140px, 26vh, 260px);
		background: var(--faint);
		border-radius: 4px;
		display: flex;
		align-items: flex-end;
		overflow: hidden;
	}
	.col b {
		width: 100%;
		background: var(--hi);
		transform: scaleY(0);
		transform-origin: bottom;
		transition: transform 0.8s var(--ease);
		transition-delay: calc(var(--i) * 50ms);
	}
	:global(.card.in) .col b {
		transform: scaleY(1);
	}
	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 20px;
		margin-top: 32px;
		font: 500 14px var(--mono);
	}
	.pills span {
		color: var(--muted);
	}
	.pills b {
		font-weight: 500;
		color: var(--fg);
		margin-left: 6px;
	}
	@media (max-width: 640px) {
		.pills {
			margin-top: 20px;
			font-size: 13px;
			gap: 6px 16px;
		}
	}
	@media (max-height: 700px) and (max-width: 640px) {
		.col {
			height: 120px;
		}
	}
</style>
