<script lang="ts">
	import { clock12, dshort } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();
	const ends = $derived([data.first_commit!, data.last_commit!]);
</script>

<div class="wrap">
	<h2 class="big head rise">How it started<br />and how it's going</h2>
	<div class="bookends">
		{#each ends as c, i (i)}
			{#if i === 1}<div class="arrow rise" style:--i={2} aria-hidden="true"><span>→</span></div>{/if}
			<div class="bookend rise" style:--i={i * 2 + 1}>
				<div class="when">{dshort(c.date)}</div>
				<div class="where">{clock12(c.time)} in {c.repo}</div>
				{#if c.subject}<div class="msg">{c.subject}</div>{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.bookends {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		gap: clamp(16px, 4vw, 48px);
		align-items: start;
		margin-top: 48px;
	}
	.when {
		font: 800 clamp(40px, 5.5vw, 76px) / 0.9 var(--display);
		font-stretch: var(--display-stretch);
	}
	.where {
		font: 500 13px var(--mono);
		color: var(--muted);
		margin: 16px 0 12px;
		overflow-wrap: anywhere;
	}
	.msg {
		font: 500 clamp(17px, 1.9vw, 24px) / 1.35 var(--mono);
		overflow-wrap: anywhere;
	}
	.msg::before,
	.msg::after {
		content: '"';
		color: var(--muted);
	}
	.arrow {
		font: 500 clamp(28px, 4vw, 48px) var(--mono);
		color: var(--hi);
		padding-top: 8px;
	}
	@media (max-width: 860px) {
		.bookends {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
		.arrow {
			justify-self: start;
			padding: 0;
		}
		.arrow span {
			display: inline-block;
			transform: rotate(90deg);
		}
	}
	@media (max-width: 640px) {
		.bookends {
			margin-top: 32px;
		}
	}
</style>
