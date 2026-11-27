<script lang="ts">
	import { clock12, dshort, duration, fmt, funFacts } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();
	const facts = $derived(funFacts(data));
</script>

<div class="wrap">
	<h2 class="big head rise">Things the log remembers</h2>
	<div class="facts">
		{#each facts as f, i (f.kind)}
			<div class="fact rise" style:--i={i + 1}>
				{#if f.kind === 'biggest'}
					<div class="fig">{fmt(f.commit.lines)}<small>lines</small></div>
					<p>
						in one commit to {f.commit.repo} on {dshort(f.commit.date)}{#if f.commit.files > 1}, across {fmt(f.commit.files)} files{/if}{#if f.commit.subject}.
							The message:{/if}
					</p>
					{#if f.commit.subject}<code>{f.commit.subject}</code>{/if}
				{:else if f.kind === 'revert'}
					{#if f.minutes !== null}
						{@const [n, unit] = duration(f.minutes)}
						<div class="fig">{fmt(n)}<small>{unit}</small></div>
						<p>from commit to revert in {f.revert.repo}{#if f.revert.reverted}. The one that got undone:{/if}</p>
					{:else}
						<div class="fig">{fmt(f.count)}</div>
						<p>{f.count === 1 ? 'revert' : 'reverts'}, the latest in {f.revert.repo}{#if f.revert.reverted}. It undid:{/if}</p>
					{/if}
					{#if f.revert.reverted}<code>{f.revert.reverted}</code>{/if}
				{:else if f.kind === 'feelings'}
					<div class="fig">{fmt(f.count)}</div>
					<p>
						{f.noClue ? 'commit messages admit to having no idea what is going on' : 'commit messages sound like you talking to yourself'}{#if f.best}.
							The best one, {dshort(f.best.date)} at {clock12(f.best.time)}:{/if}
					</p>
					{#if f.best}<code>{f.best.subject}</code>{/if}
				{:else if f.kind === 'cleanup'}
					<div class="fig">{fmt(f.commit.lines)}<small>lines</small></div>
					<p>
						deleted in one commit to {f.commit.repo} on {dshort(f.commit.date)}, your biggest cleanup{#if f.commit.subject}. The message:{/if}
					</p>
					{#if f.commit.subject}<code>{f.commit.subject}</code>{/if}
				{:else if f.kind === 'shortest'}
					<div class="fig">{f.commit.subject.length}<small>{f.commit.subject.length === 1 ? 'char' : 'chars'}</small></div>
					<p>in your shortest commit message, {dshort(f.commit.date)} in {f.commit.repo}:</p>
					<code>{f.commit.subject}</code>
				{:else}
					<div class="fig">{fmt(f.file.commits)}<small>edits</small></div>
					<p>to your most edited file, {fmt(f.file.churn)} lines of churn in total:</p>
					<code><span>{f.file.repo}/</span>{f.file.path}</code>
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.facts {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0 clamp(24px, 4vw, 64px);
		margin-top: 40px;
	}
	.fact {
		padding: 20px 0 24px;
		border-top: 2px solid var(--ink);
	}
	.fig {
		font: 800 clamp(48px, 6.5vw, 88px) / 0.9 var(--display);
		font-stretch: var(--display-stretch);
		letter-spacing: -0.01em;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}
	.fig small {
		font-size: 0.45em;
		margin-left: 4px;
	}
	.fact p {
		margin-top: 12px;
		font-size: 16px;
		line-height: 1.4;
		max-width: 36ch;
	}
	code {
		display: block;
		margin-top: 12px;
		font: 500 14px/1.45 var(--mono);
		color: var(--hi);
		overflow-wrap: anywhere;
	}
	code span {
		color: var(--muted);
	}
	@media (max-width: 640px) {
		.facts {
			margin-top: 24px;
			grid-template-columns: minmax(0, 1fr);
		}
		.fact {
			padding: 12px 0 16px;
			display: grid;
			grid-template-columns: 124px minmax(0, 1fr);
			column-gap: 16px;
			align-items: start;
		}
		.fig {
			font-size: 32px;
			grid-row: span 2;
		}
		.fig small {
			display: block;
			margin: 4px 0 0;
			font-size: 16px;
		}
		.fact p {
			font-size: 14px;
			margin-top: 0;
		}
		code {
			font-size: 13px;
			margin-top: 8px;
		}
	}
	@media (max-height: 760px) and (min-width: 861px) {
		.fig {
			font-size: clamp(40px, 9vh, 72px);
		}
		.facts {
			margin-top: 24px;
		}
	}
	@media (max-height: 760px) {
		.facts {
			margin-top: 16px;
		}
		.fact {
			padding: 12px 0;
		}
		.fact p {
			margin-top: 8px;
			font-size: 14px;
		}
		code {
			margin-top: 8px;
			font-size: 13px;
		}
	}
	@media (max-height: 760px) and (max-width: 640px) {
		.fact p {
			margin-top: 0;
		}
	}
	@media (max-height: 700px) and (max-width: 640px) {
		.fig {
			font-size: 28px;
		}
		.fact p {
			font-size: 13px;
			line-height: 1.35;
		}
		code {
			font-size: 12px;
			margin-top: 4px;
		}
		.fact {
			padding: 8px 0;
		}
		.fact:nth-child(4) {
			display: none;
		}
	}
</style>
