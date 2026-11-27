<script lang="ts">
	import { DAY_MS, MONTHS, MONTHS_LONG, dshort, fmt, isoDay, pct, plural, throughDay, utc } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 6 ? 2 : n <= 14 ? 3 : 4);
	const year = $derived(data.year);
	const last = $derived(throughDay(data));
	const busiest = $derived(data.busiest_day?.date ?? null);
	const cls = (key: string) => (key > last ? 'fut' : `l${level(data.per_day[key] ?? 0)}`);
	const tip = (key: string) => {
		const n = data.per_day[key] ?? 0;
		return `${dshort(key)}: ${plural(n, 'commit')}`;
	};

	interface Cell {
		key: string;
		x: number;
		y: number;
		w: number;
	}

	/** GitHub-style strip, weeks as columns. */
	const strip = $derived.by(() => {
		const s = 12;
		const step = 15;
		const yearStart = Date.UTC(year, 0, 1);
		const yearEnd = Date.UTC(year, 11, 31);
		const start = yearStart - ((new Date(yearStart).getUTCDay() + 6) % 7) * DAY_MS;
		const weeks = Math.floor((yearEnd - start) / DAY_MS / 7) + 1;
		const offX = 28;
		const offY = 20;
		const cells: Cell[] = [];
		for (let w = 0; w < weeks; w++) {
			for (let r = 0; r < 7; r++) {
				const t = start + (w * 7 + r) * DAY_MS;
				if (t >= yearStart && t <= yearEnd) cells.push({ key: isoDay(t), x: offX + w * step, y: offY + r * step, w });
			}
		}
		const months = MONTHS.map((m, i) => ({ m, x: offX + Math.floor((Date.UTC(year, i, 1) - start) / DAY_MS / 7) * step }));
		return { s, offX, offY, step, cells, months, W: offX + weeks * step, H: offY + 7 * step };
	});

	/** Twelve small month calendars, three across, for narrow screens. */
	const calendars = $derived.by(() => {
		const s = 11;
		const step = 13;
		const mw = 7 * step;
		const mh = 16 + 6 * step;
		const gx = 16;
		const gy = 12;
		const cells: Cell[] = [];
		const labels: { m: string; x: number; y: number }[] = [];
		for (let m = 0; m < 12; m++) {
			const ox = (m % 3) * (mw + gx);
			const oy = Math.floor(m / 3) * (mh + gy);
			labels.push({ m: MONTHS[m], x: ox, y: oy + 10 });
			const first = Date.UTC(year, m, 1);
			const lead = (new Date(first).getUTCDay() + 6) % 7;
			const days = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
			for (let d = 0; d < days; d++) {
				const slot = lead + d;
				cells.push({ key: isoDay(first + d * DAY_MS), x: ox + (slot % 7) * step, y: oy + 16 + Math.floor(slot / 7) * step, w: m });
			}
		}
		return { s, cells, labels, W: 3 * mw + 2 * gx, H: 4 * mh + 3 * gy };
	});

	const pm = $derived(data.per_month);
	const top = $derived(pm.indexOf(Math.max(...pm)));
	const elapsed = $derived(Math.round((utc(last) - Date.UTC(year, 0, 1)) / DAY_MS) + 1);
	const full = $derived(last === `${year}-12-31`);
</script>

<div class="wrap heat">
	<div class="heat-head">
		<div>
			<div class="big rise"><span data-count={pm[top]}>{fmt(pm[top])}</span></div>
			<p class="lede rise" style:--i={1}>
				{pm[top] === 1 ? 'commit' : 'commits'} in {MONTHS_LONG[top]}, {pct(pm[top], data.totals.commits)}% of the year
			</p>
		</div>
		<div class="legend rise" style:--i={2}>
			less
			<svg viewBox="0 0 72 12" aria-hidden="true">
				{#each [0, 1, 2, 3, 4] as l (l)}<rect class="l{l}" x={l * 15} width="12" height="12" rx="2" />{/each}
			</svg>
			more
		</div>
	</div>

	<svg
		class="h"
		viewBox="0 0 {strip.W} {strip.H}"
		width={strip.W}
		height={strip.H}
		role="img"
		aria-label="Commits per day in {year}"
	>
		{#each strip.months as { m, x } (m)}<text {x} y="12">{m}</text>{/each}
		{#each ['M', '', 'W', '', 'F'] as l, r (r)}{#if l}<text x="0" y={strip.offY + r * strip.step + 10}>{l}</text>{/if}{/each}
		{#each strip.cells as c (c.key)}
			<rect
				class="cell {cls(c.key)}"
				x={c.x}
				y={c.y}
				width={strip.s}
				height={strip.s}
				rx="2"
				style:transition-delay="{c.w * 10}ms"><title>{tip(c.key)}</title></rect
			>
			{#if c.key === busiest}<rect class="ring" x={c.x - 2} y={c.y - 2} width={strip.s + 4} height={strip.s + 4} rx="3" />{/if}
		{/each}
	</svg>

	<svg class="v" viewBox="0 0 {calendars.W} {calendars.H}" role="img" aria-label="Commits per day in {year}, by month">
		{#each calendars.labels as { m, x, y } (m)}<text {x} {y}>{m}</text>{/each}
		{#each calendars.cells as c (c.key)}
			<rect
				class="cell {cls(c.key)}"
				x={c.x}
				y={c.y}
				width={calendars.s}
				height={calendars.s}
				rx="2"
				style:transition-delay="{c.w * 40}ms"><title>{tip(c.key)}</title></rect
			>
			{#if c.key === busiest}<rect class="ring" x={c.x - 1.5} y={c.y - 1.5} width={calendars.s + 3} height={calendars.s + 3} rx="3" />{/if}
		{/each}
	</svg>

	<p class="note heat-note rise" style:--i={3}>
		{#if busiest}The ringed square is {dshort(busiest)}, your busiest day.{/if}
		{fmt(data.totals.active_days)} of {fmt(elapsed)} days{full ? '' : ' so far'} had a commit.
	</p>
</div>

<style>
	.heat svg {
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	.heat .v {
		display: none;
	}
	.heat text {
		font: 500 10px var(--mono);
		fill: var(--muted);
	}
	.cell {
		opacity: 0;
		transition: opacity 0.4s var(--ease);
	}
	:global(.card.in) .cell {
		opacity: 1;
	}
	.l0 {
		fill: rgba(240, 235, 223, 0.07);
	}
	.l1 {
		fill: var(--add);
		fill-opacity: 0.28;
	}
	.l2 {
		fill: var(--add);
		fill-opacity: 0.5;
	}
	.l3 {
		fill: var(--add);
		fill-opacity: 0.75;
	}
	.l4 {
		fill: var(--add);
	}
	.fut {
		fill: rgba(240, 235, 223, 0.025);
	}
	.ring {
		fill: none;
		stroke: var(--paper);
		stroke-width: 1.5;
	}
	.heat-head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 32px;
		flex-wrap: wrap;
		margin-bottom: 40px;
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 4px;
		font: 500 11px var(--mono);
		color: var(--muted);
	}
	.heat .legend svg {
		width: 72px;
		height: 12px;
	}
	@media (max-width: 640px) {
		.heat-note {
			font-size: 13px;
		}
		.legend {
			display: none;
		}
		.heat .h {
			display: none;
		}
		.heat .v {
			display: block;
			width: 100%;
			max-width: 360px;
			height: auto;
			max-height: 56svh;
		}
		.heat-head {
			margin-bottom: 20px;
		}
	}
	@media (max-height: 700px) and (max-width: 640px) {
		.heat .v {
			max-height: 48svh;
		}
	}
</style>
