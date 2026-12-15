<script lang="ts">
	import { clock12, dshort, fmt, max } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const L = $derived(data.late_night);
	const top = $derived(Math.max(1, max(L.by_hour)));
	const latest = $derived(L.latest);
	const subject = $derived(latest?.subject ? (latest.subject.length > 140 ? `${latest.subject.slice(0, 137)}...` : latest.subject) : '');
</script>

<div class="wrap split">
	<div>
		<div class="big rise"><span data-count={L.count}>{fmt(L.count)}</span></div>
		<p class="lede rise" style:--i={1}>{L.count === 1 ? 'commit' : 'commits'} between midnight and 5 AM</p>
	</div>
	<div class="rise" style:--i={2}>
		<div class="night">
			{#each L.by_hour as n, h (h)}
				<div>
					<em>{fmt(n)}</em>
					<b class="grow" style:height="{Math.max(1, (n / top) * 100)}%" style:--i={h}></b>
					<span>{h === 0 ? 12 : h}AM</span>
				</div>
			{/each}
		</div>
		{#if latest}
			<p class="quote">
				<span>The latest you stayed up, {clock12(latest.time)} on {dshort(latest.date)} in {latest.repo}</span>
				{subject}
			</p>
		{/if}
	</div>
</div>

<style>
	.night {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: clamp(8px, 2vw, 20px);
		align-items: end;
		height: clamp(160px, 30vh, 300px);
	}
	.night div {
		height: 100%;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 8px;
	}
	.night b {
		display: block;
		background: var(--ink);
		border-radius: 4px 4px 0 0;
		transform: scaleY(0);
		transform-origin: bottom;
		transition: transform 0.8s var(--ease);
		transition-delay: calc(var(--i) * 70ms);
		min-height: 2px;
	}
	:global(.card.in) .night b {
		transform: scaleY(1);
	}
	.night span {
		font: 500 12px var(--mono);
	}
	.night em {
		font: 800 clamp(22px, 3vw, 36px) var(--display);
		font-stretch: var(--display-stretch);
		font-style: normal;
	}
	.quote {
		margin-top: 32px;
		padding: 16px 0 0;
		border-top: 2px solid currentColor;
		font: 500 clamp(14px, 1.4vw, 17px) / 1.5 var(--mono);
		max-width: 60ch;
		overflow-wrap: anywhere;
	}
	.quote span {
		display: block;
		color: var(--muted);
		margin-bottom: 8px;
		font-size: 0.85em;
	}
	@media (max-height: 700px) and (max-width: 640px) {
		.night {
			height: 140px;
		}
	}
</style>
