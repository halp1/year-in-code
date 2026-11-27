<script lang="ts">
	import { DAYS, fmt, hour12, max, plural } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const H = $derived(data.hours);
	const W = $derived(data.weekdays);
	const peakH = $derived(H.indexOf(max(H)));
	const peakW = $derived(W.indexOf(max(W)));

	const C = 260;
	const R0 = 96;
	const SPAN = 140;
	const pt = (r: number, a: number) => `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;

	const segs = $derived.by(() => {
		const top = Math.max(1, max(H));
		const gap = 0.022;
		return H.map((n, h) => {
			const a0 = (h / 24) * 2 * Math.PI - Math.PI / 2 + gap;
			const a1 = ((h + 1) / 24) * 2 * Math.PI - Math.PI / 2 - gap;
			const r1 = R0 + 4 + Math.sqrt(n / top) * SPAN;
			const late = h < 5;
			return {
				h,
				n,
				fill: h === peakH ? 'var(--hi)' : late ? 'var(--lo)' : 'var(--fg)',
				op: h === peakH || late ? 1 : 0.42,
				d: `M${pt(R0, a0)} L${pt(r1, a0)} A${r1} ${r1} 0 0 1 ${pt(r1, a1)} L${pt(R0, a1)} A${R0} ${R0} 0 0 0 ${pt(R0, a0)} Z`
			};
		});
	});

	const labels = [
		[0, '12a'],
		[6, '6a'],
		[12, '12p'],
		[18, '6p']
	].map(([h, text]) => {
		const a = ((h as number) / 24) * 2 * Math.PI - Math.PI / 2;
		return { text: text as string, x: C + (R0 - 22) * Math.cos(a), y: C + (R0 - 22) * Math.sin(a) + 4 };
	});
</script>

<div class="wrap split even">
	<div>
		<div class="big word rise">{hour12(peakH)}</div>
		<p class="lede rise" style:--i={1}>was your hour, with {plural(H[peakH], 'commit')}</p>
		<p class="note rise" style:--i={2}>
			{DAYS[peakW]} led the week with {fmt(W[peakW])}. Weekends got {fmt(data.totals.weekend)}.
		</p>
		<div class="week rise" style:--i={3}>
			{#each W as n, i (i)}
				<div>
					<span class="col"
						><b class="grow" class:top={i === peakW} style:height="{((n / Math.max(1, W[peakW])) * 100).toFixed(1)}%" style:--i={i}
						></b></span
					>{DAYS[i][0]}
				</div>
			{/each}
		</div>
	</div>
	<div class="clock rise" style:--i={1}>
		<svg viewBox="0 0 520 520" role="img" aria-label="Commits by hour of day">
			{#each segs as s (s.h)}
				<path class="seg" style:--i={s.h} fill={s.fill} fill-opacity={s.op} d={s.d}><title>{hour12(s.h)}: {plural(s.n, 'commit')}</title></path>
			{/each}
			{#each labels as l (l.text)}<text x={l.x} y={l.y} text-anchor="middle">{l.text}</text>{/each}
		</svg>
	</div>
</div>

<style>
	.clock svg {
		width: 100%;
		max-width: 520px;
		height: auto;
		display: block;
		margin: 0 auto;
		overflow: visible;
	}
	.seg {
		transform-origin: 260px 260px;
		transform: scale(0.3);
		opacity: 0;
		transition:
			transform 0.8s var(--ease),
			opacity 0.5s var(--ease);
		transition-delay: calc(var(--i) * 25ms);
	}
	:global(.card.in) .seg {
		transform: none;
		opacity: 1;
	}
	.clock text {
		font: 500 13px var(--mono);
		fill: var(--muted);
	}
	.week {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 8px;
		margin-top: 32px;
		max-width: 380px;
	}
	.week div {
		display: grid;
		gap: 8px;
		justify-items: center;
		font: 500 11px var(--mono);
		color: var(--muted);
	}
	.col {
		width: 100%;
		height: 72px;
		display: flex;
		align-items: flex-end;
	}
	.col b {
		width: 100%;
		background: var(--fg);
		opacity: 0.4;
		border-radius: 3px 3px 0 0;
		transform: scaleY(0);
		transform-origin: bottom;
		transition: transform 0.7s var(--ease);
		transition-delay: calc(var(--i) * 50ms);
	}
	.col b.top {
		background: var(--hi);
		opacity: 1;
	}
	:global(.card.in) .col b {
		transform: scaleY(1);
	}
	@media (max-width: 860px) {
		.clock svg {
			max-width: 380px;
		}
	}
	@media (max-width: 640px) {
		.clock svg {
			max-width: 300px;
		}
		.week {
			margin-top: 20px;
		}
		.col {
			height: 56px;
		}
	}
	@media (max-height: 700px) and (max-width: 640px) {
		.clock svg {
			max-width: 220px;
		}
		.col {
			height: 40px;
		}
	}
</style>
