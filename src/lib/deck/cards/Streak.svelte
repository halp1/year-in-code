<script lang="ts">
	import { dshort, fmt, max, plural, streakDays, sum } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const S = $derived(data.streak!);
	const days = $derived(streakDays(data));
	const top = $derived(Math.max(1, max(days)));
</script>

<div class="wrap">
	<div class="big rise"><span data-count={S.days}>{fmt(S.days)}</span></div>
	<p class="lede rise" style:--i={1}>days in a row, {dshort(S.start)} to {dshort(S.end)}</p>
	<p class="note rise" style:--i={2}>
		{plural(sum(days), 'commit')} without a day off. The quietest day had {fmt(Math.min(...days))}, the loudest had {fmt(top)}.
	</p>
	<div class="streak rise" style:--i={2}>
		{#each days as n, i (i)}<b class="grow" style:height="{Math.max(4, (n / top) * 100)}%" style:--i={i} title={String(n)}></b>{/each}
	</div>
	<div class="axis"><span>{dshort(S.start)}</span><span>{dshort(S.end)}</span></div>
</div>

<style>
	.streak {
		display: flex;
		gap: clamp(2px, 0.6vw, 6px);
		align-items: flex-end;
		height: clamp(120px, 24vh, 220px);
		margin-top: 40px;
	}
	.streak b {
		flex: 1;
		background: var(--ink);
		border-radius: 3px;
		transform: scaleY(0);
		transform-origin: bottom;
		transition: transform 0.6s var(--ease);
		transition-delay: calc(min(var(--i), 60) * 35ms);
	}
	:global(.card.in) .streak b {
		transform: scaleY(1);
	}
	.axis {
		display: flex;
		justify-content: space-between;
		margin-top: 12px;
		font: 500 12px var(--mono);
		color: var(--muted);
	}
	@media (max-height: 760px) {
		.streak {
			margin-top: 24px;
			height: 18vh;
		}
	}
</style>
