<script lang="ts">
	import { clock12, dshort, fmt, hour12, list, plural } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const B = $derived(data.busiest_day!);
	const [topRepo, topN] = $derived(B.repos[0]);
	const rest = $derived(B.repos.slice(1));
	const samples = $derived(B.samples.filter((s) => s.subject).slice(0, 6));
</script>

<div class="wrap">
	<div class="split even">
		<div>
			<div class="big word rise">{dshort(B.date)}</div>
			<p class="lede rise" style:--i={1}>
				{plural(B.commits, 'commit')} in one day{#if B.tied_with.length}, tied with {list(B.tied_with.map(dshort))}{/if}
			</p>
		</div>
		<p class="note rise" style:--i={2}>
			{#if rest.length}<strong>{fmt(topN)}</strong> of them went into {topRepo}{:else}All in {topRepo}{/if}, between {clock12(B.first)} and
			{clock12(B.last)}.
			{#if rest.length}The rest went to {list(rest.map(([r, n]) => `${r} (${fmt(n)})`))}.{/if}
		</p>
	</div>
	<div class="rise" style:--i={2}>
		<div class="day">
			{#each B.times as m, i (i)}<b class="grow" style:left="{((m / 1440) * 100).toFixed(2)}%" style:--i={i}></b>{/each}
		</div>
		<div class="axis" aria-hidden="true">
			{#each [0, 6, 12, 18] as h (h)}<span style:left="{(h / 24) * 100}%">{hour12(h)}</span>{/each}
		</div>
		{#if samples.length}
			<div class="log">
				{#each samples as s, i (i)}<div><span>{s.time}</span><span>{s.repo}</span><span>{s.subject}</span></div>{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	.day {
		position: relative;
		height: 96px;
		margin-top: 24px;
		border-bottom: 1px solid var(--faint);
	}
	.day b {
		position: absolute;
		bottom: 0;
		width: 2px;
		margin-left: -1px;
		height: 72px;
		background: var(--fg);
		opacity: 0.5;
		transform: scaleY(0);
		transform-origin: bottom;
		transition: transform 0.5s var(--ease);
		transition-delay: calc(min(var(--i), 80) * 12ms);
	}
	:global(.card.in) .day b {
		transform: scaleY(1);
	}
	.axis {
		position: relative;
		height: 20px;
		font: 500 11px var(--mono);
		color: var(--muted);
	}
	.axis span {
		position: absolute;
		top: 8px;
		transform: translateX(-50%);
	}
	.axis span:first-child {
		transform: none;
	}
	.log {
		margin-top: 24px;
		display: grid;
		font: 500 13px/1.4 var(--mono);
	}
	.log div {
		display: grid;
		grid-template-columns: 6ch 9rem minmax(0, 1fr);
		gap: 12px;
		padding: 8px 0;
		border-top: 1px solid var(--faint);
	}
	.log span:nth-child(1),
	.log span:nth-child(2) {
		color: var(--muted);
	}
	.log span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@media (max-width: 640px) {
		.log div {
			grid-template-columns: 5ch minmax(0, 1fr);
		}
		.log span:nth-child(2) {
			display: none;
		}
	}
	@media (max-height: 760px) {
		.log div:nth-child(n + 5) {
			display: none;
		}
		.day {
			height: 72px;
			margin-top: 16px;
		}
		.day b {
			height: 56px;
		}
	}
</style>
