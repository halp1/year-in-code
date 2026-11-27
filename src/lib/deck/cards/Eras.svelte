<script lang="ts">
	import { MONTHS, eraRows, fmt, max, pad2, plural, throughDay, yearPercent } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const x = (iso: string) => yearPercent(data.year, iso);
	const born = $derived(new Set(data.totals.repos_born));
	const era = $derived(eraRows(data));
	const maxDay = $derived(Math.max(1, max(era.rows.flatMap((r) => Object.values(r.days)))));
	const now = $derived(x(throughDay(data)) + 100 / 366);
</script>

<div class="wrap">
	<div class="eras-head">
		<div class="pair">
			{#if born.size}
				<div class="big mid rise"><span data-count={born.size}>{fmt(born.size)}</span></div>
				<p class="lede rise" style:--i={1}>{born.size === 1 ? 'repo was' : 'repos were'} started this year</p>
			{:else}
				<div class="big mid rise"><span data-count={data.repos.length}>{fmt(data.repos.length)}</span></div>
				<p class="lede rise" style:--i={1}>repos, all older than {data.year}</p>
			{/if}
		</div>
		{#if born.size}
			<div class="key rise" style:--i={2}><span><i class="b"></i>new in {data.year}</span><span><i></i>older</span></div>
		{/if}
	</div>
	<div class="eras rise" style:--i={2}>
		<div class="grid" aria-hidden="true">
			{#each MONTHS as m, i (i)}<i style:left="{x(`${data.year}-${pad2(i + 1)}-01`)}%">{m[0]}</i>{/each}
			<i class="now" style:left="{now}%"></i>
		</div>
		{#each era.rows as r, i (r.repo)}
			<div class="row" class:born={born.has(r.repo)}>
				<span>{r.repo}</span>
				<div class="lane">
					<b class="span grow" style:left="{x(r.first)}%" style:width="{Math.max(0.3, x(r.last) - x(r.first))}%" style:--i={i}></b>
					{#each Object.entries(r.days) as [d, n] (d)}
						<b class="tick" style:left="{x(d) + 0.14}%" style:height="{4 + Math.sqrt(n / maxDay) * 12}px" style:--i={i}></b>
					{/each}
				</div>
				<span class="n">{fmt(r.commits)}</span>
			</div>
		{/each}
	</div>
	<p class="note eras-note rise" style:--i={3}>
		Each tick is a day with commits.
		{#if era.left}{plural(era.left, 'smaller repo')} left off.{/if}
	</p>
</div>

<style>
	.eras {
		--label: 9.5rem;
		--num: 3ch;
		position: relative;
		margin-top: 40px;
	}
	.row {
		display: grid;
		grid-template-columns: var(--label) minmax(0, 1fr) var(--num);
		gap: 12px;
		align-items: center;
		height: clamp(13px, 2.2vh, 20px);
	}
	.row span {
		font: 500 12px var(--mono);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.row .n {
		text-align: right;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		overflow: visible;
	}
	.lane {
		position: relative;
		height: 100%;
	}
	.span {
		position: absolute;
		top: 50%;
		height: 2px;
		margin-top: -1px;
		background: var(--fg);
		opacity: 0.25;
		transform-origin: left;
		transform: scaleX(0);
		transition: transform 0.9s var(--ease);
		transition-delay: calc(var(--i, 0) * 30ms);
	}
	.tick {
		position: absolute;
		top: 0;
		bottom: 0;
		margin: auto 0 auto -1px;
		width: 3px;
		border-radius: 1px;
		background: var(--fg);
		opacity: 0;
		transition: opacity 0.5s var(--ease);
		transition-delay: calc(300ms + var(--i, 0) * 30ms);
	}
	.born .tick {
		background: var(--hi);
	}
	:global(.card.in) .span {
		transform: scaleX(1);
	}
	:global(.card.in) .tick {
		opacity: 1;
	}
	.grid {
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(var(--label) + 12px);
		right: calc(var(--num) + 12px);
		pointer-events: none;
	}
	.grid i {
		position: absolute;
		top: -20px;
		bottom: 0;
		border-left: 1px solid var(--faint);
		font: 500 10px var(--mono);
		color: var(--muted);
		font-style: normal;
		padding-left: 4px;
	}
	.grid i.now {
		border-left: 1px dashed var(--fg);
		opacity: 0.5;
	}
	.eras-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 16px 32px;
		flex-wrap: wrap;
	}
	.pair {
		display: flex;
		align-items: flex-end;
		gap: 24px;
		flex-wrap: wrap;
	}
	.pair .lede {
		margin: 0 0 8px;
	}
	.key {
		display: flex;
		gap: 16px;
		font: 500 12px var(--mono);
		color: var(--muted);
	}
	.key i {
		display: inline-block;
		width: 3px;
		height: 12px;
		vertical-align: -2px;
		margin-right: 8px;
		background: var(--fg);
	}
	.key i.b {
		background: var(--hi);
	}
	@media (max-width: 640px) {
		.eras {
			--label: 6.5rem;
			margin-top: 36px;
		}
		.pair {
			gap: 12px;
		}
		.eras-note {
			display: none;
		}
		.row {
			height: 15px;
		}
		.row span {
			font-size: 11px;
		}
	}
	@media (max-height: 900px) {
		.eras {
			margin-top: 32px;
		}
	}
	@media (max-height: 760px) {
		.eras {
			margin-top: 28px;
		}
		.row {
			height: 13px;
		}
		.row span {
			font-size: 11px;
		}
		.eras-note {
			display: none;
		}
	}
</style>
