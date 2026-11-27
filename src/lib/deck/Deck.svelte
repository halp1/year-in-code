<script lang="ts">
	import './deck.css';
	import { onMount, type Component } from 'svelte';
	import { page } from '$app/state';
	import type { DeckData } from './types.ts';
	import { cardLabel, cardTheme, fmt, isLightTheme, pad2, selectCards, type CardId } from './cards.ts';
	import type { CardProps } from './props.ts';
	import Cover from './cards/Cover.svelte';
	import Totals from './cards/Totals.svelte';
	import Heatmap from './cards/Heatmap.svelte';
	import Repos from './cards/Repos.svelte';
	import Eras from './cards/Eras.svelte';
	import Clock from './cards/Clock.svelte';
	import LateNight from './cards/LateNight.svelte';
	import Languages from './cards/Languages.svelte';
	import Types from './cards/Types.svelte';
	import Streak from './cards/Streak.svelte';
	import Busiest from './cards/Busiest.svelte';
	import Facts from './cards/Facts.svelte';
	import Bookends from './cards/Bookends.svelte';
	import Closing from './cards/Closing.svelte';
	import Empty from './cards/Empty.svelte';

	interface Props {
		data: DeckData;
		owner: boolean;
		login: string;
		reposUrl?: string;
	}

	let { data, owner, login, reposUrl }: Props = $props();

	const CARDS: Record<CardId, Component<CardProps>> = {
		cover: Cover,
		totals: Totals,
		heatmap: Heatmap,
		repos: Repos,
		eras: Eras,
		clock: Clock,
		latenight: LateNight,
		languages: Languages,
		types: Types,
		streak: Streak,
		busiest: Busiest,
		facts: Facts,
		bookends: Bookends,
		closing: Closing,
		empty: Empty
	};

	const ids = $derived(selectCards(data));
	const n = $derived(ids.length);
	const still = $derived(page.url.searchParams.has('still'));

	let scroller: HTMLElement | undefined;
	let current = $state(0);
	let seen = $state<boolean[]>([]);
	let reduce = false;

	const sections = () => (scroller ? [...scroller.querySelectorAll<HTMLElement>(':scope > section')] : []);

	function countUp(el: HTMLElement) {
		const target = Number(el.dataset.count);
		if (reduce || el.dataset.done) {
			el.textContent = fmt(target);
			return;
		}
		el.dataset.done = '1';
		const t0 = performance.now();
		const tick = (now: number) => {
			const p = Math.min(1, (now - t0) / 900);
			el.textContent = fmt(Math.round(target * (1 - Math.pow(1 - p, 3))));
			if (p < 1) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	}

	function setCurrent(i: number) {
		current = i;
		if (seen[i]) return;
		seen[i] = true;
		sections()[i]?.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp);
	}

	function indexAt() {
		if (!scroller) return 0;
		const mid = scroller.scrollTop + scroller.clientHeight / 2;
		const i = sections().findIndex((s) => s.offsetTop <= mid && s.offsetTop + s.offsetHeight > mid);
		return i < 0 ? 0 : i;
	}

	function go(i: number) {
		i = Math.max(0, Math.min(n - 1, i));
		const target = sections()[i];
		if (target) scroller?.scrollTo({ top: target.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
		setCurrent(i);
	}

	/** Shrinks oversized headlines so they never spill into the next column. */
	function fit() {
		scroller?.querySelectorAll<HTMLElement>('.big').forEach((el) => {
			el.style.fontSize = '';
			const room = el.parentElement?.clientWidth ?? 0;
			const size = parseFloat(getComputedStyle(el).fontSize);
			if (room && el.scrollWidth > room) el.style.fontSize = `${Math.floor(((size * room) / el.scrollWidth) * 0.98)}px`;
		});
	}

	function onclick(e: MouseEvent) {
		const target = e.target as Element;
		if (target.closest('button, a, summary, details, [title], rect, path')) return;
		if (getSelection()?.toString()) return;
		go(current + 1);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const el = e.target as Element | null;
		if (el?.closest('input, textarea, select, [contenteditable]')) return;
		if (e.key === ' ' && el?.closest('button, a, summary')) return;
		const next = ['ArrowDown', 'PageDown', 'ArrowRight', 'j', ' '];
		const prev = ['ArrowUp', 'PageUp', 'ArrowLeft', 'k'];
		let to: number | null = null;
		if (next.includes(e.key)) to = current + (e.shiftKey && e.key === ' ' ? -1 : 1);
		else if (prev.includes(e.key)) to = current - 1;
		else if (e.key === 'Home') to = 0;
		else if (e.key === 'End') to = n - 1;
		if (to === null) return;
		e.preventDefault();
		go(to);
	}

	onMount(() => {
		reduce = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
		const overflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		fit();
		document.fonts?.ready.then(fit);
		setCurrent(indexAt());
		return () => {
			document.body.style.overflow = overflow;
		};
	});
</script>

<svelte:window onresize={fit} {onkeydown} />

<div
	class="deck"
	class:still
	style:--barfg={isLightTheme(ids[current]) ? 'var(--ink)' : 'var(--paper)'}
	style:--navfg={isLightTheme(ids[current]) ? 'var(--ink)' : 'var(--paper)'}
>
	{#if n > 1}
		<div class="bar" aria-hidden="true">
			{#each ids as id, i (id)}<i class:on={i <= current}></i>{/each}
		</div>
	{/if}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<main class="scroller" bind:this={scroller} aria-label="{data.year} in code" onscroll={() => setCurrent(indexAt())} {onclick}>
		{#each ids as id, i (id)}
			{@const Card = CARDS[id]}
			<section class="card {cardTheme(id)}" class:in={seen[i]} aria-label={cardLabel(id, data.year)} aria-roledescription="card">
				<p class="hunk rise">@@ <b>{pad2(i + 1)}</b>/{n} @@ {cardLabel(id, data.year)}</p>
				<Card {data} {owner} {login} {reposUrl} {go} />
			</section>
		{/each}
	</main>
	{#if n > 1}
		<nav class="nav" aria-label="Cards">
			<span class="count" aria-live="polite">{current + 1} / {n}</span>
			<button type="button" aria-label="Previous card" onclick={() => go(current - 1)}>
				<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg>
			</button>
			<button type="button" aria-label="Next card" onclick={() => go(current + 1)}>
				<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>
			</button>
		</nav>
	{/if}
</div>
