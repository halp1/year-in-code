<script lang="ts">
	import { codeLanguages, fmt, pct, sum } from '../cards.ts';
	import type { CardProps } from '../props.ts';

	let { data }: CardProps = $props();

	const langs = $derived(codeLanguages(data));
	const total = $derived(sum(langs.map((l) => l.touches)));
	const top = $derived(langs[0]);
	const md = $derived(data.languages.find((l) => l.lang === 'Markdown' && l.touches > 0));
</script>

<div class="wrap split">
	<div>
		<div class="big word rise">{top.lang}</div>
		<p class="lede rise" style:--i={1}>in {pct(top.touches, total)}% of the code files you changed</p>
		{#if md}
			<p class="note rise" style:--i={2}>You also edited Markdown {fmt(md.touches)} {md.touches === 1 ? 'time' : 'times'}.</p>
		{/if}
	</div>
	{#if langs.length > 1}
		<ol class="rank rise" style:--i={2}>
			{#each langs.slice(0, 9) as l, i (l.lang)}
				<li>
					<span class="k">{i + 1}</span>
					<span class="name">{l.lang}</span>
					<span class="track"><b class:top={i === 0} style:--w={(l.touches / top.touches).toFixed(3)} style:--i={i}></b></span>
					<span class="n">{pct(l.touches, total)}%</span>
				</li>
			{/each}
		</ol>
	{/if}
</div>
