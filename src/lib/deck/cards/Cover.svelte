<script lang="ts">
	import { fmt, plural } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data, login }: CardProps = $props();
	const t = $derived(data.totals);
</script>

<div class="wrap">
	<h1 class="big title rise">{data.year}<br />in code</h1>
	<p class="lede rise" style:--i={1}>@{login}, across {plural(t.repos, 'repo')}</p>
	<div class="diff rise" style:--i={2}>
		<div><span class="hi">+</span><span>{plural(t.commits, 'commit')}</span></div>
		<div><span class="hi">+</span><span>{fmt(t.add)} lines</span></div>
		<div><span class="lo">-</span><span>{fmt(t.rem)} lines</span></div>
	</div>
</div>
<p class="hint">Scroll, tap or press space</p>

<style>
	.lede {
		overflow-wrap: anywhere;
	}
	.diff {
		margin-top: 40px;
		font: 500 clamp(15px, 1.6vw, 20px) / 1.7 var(--mono);
	}
	.diff div {
		display: flex;
		gap: 16px;
	}
	.diff span:first-child {
		width: 1ch;
	}
	.hint {
		position: absolute;
		left: var(--pad);
		bottom: max(24px, env(safe-area-inset-bottom));
		font: 500 12px var(--mono);
		color: var(--muted);
	}
	@media (max-width: 640px) {
		.hint {
			display: none;
		}
	}
</style>
