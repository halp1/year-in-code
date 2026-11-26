<script lang="ts">
	import { onMount } from 'svelte';
	import { ET, formatClock, formatMoment, viewerZone } from './time';

	interface Props {
		/** Server time at load, in ms. */
		now: number;
		releaseAt: number;
		onzero: () => void;
	}
	let { now, releaseAt, onzero }: Props = $props();

	let offset = 0;
	let ticked = $state<number | null>(null);
	let zone = $state<string | undefined>(ET);
	let fired = false;
	const current = $derived(ticked ?? now);

	// Each load brings a fresh server time, so the offset follows it.
	$effect(() => {
		offset = now - Date.now();
		ticked = null;
		fired = false;
	});

	onMount(() => {
		zone = viewerZone();
		let timer: ReturnType<typeof setTimeout>;
		const tick = () => {
			const t = Date.now() + offset;
			ticked = t;
			if (t >= releaseAt && !fired) {
				fired = true;
				onzero();
			}
			timer = setTimeout(tick, 1000 - (t % 1000) + 5);
		};
		tick();
		return () => clearTimeout(timer);
	});

	const left = $derived(Math.max(0, releaseAt - current));
	const parts = $derived([
		['days', Math.floor(left / 86_400_000)],
		['hours', Math.floor(left / 3_600_000) % 24],
		['min', Math.floor(left / 60_000) % 60],
		['sec', Math.floor(left / 1000) % 60]
	] as const);
	const local = $derived(zone && zone !== ET ? formatMoment(releaseAt, zone) : null);
</script>

<div class="countdown">
	<div class="digits" role="timer" aria-label="Time until release">
		{#each parts as [label, value], i (label)}
			<div class="unit">
				<span class="n">{i === 0 ? value : String(value).padStart(2, '0')}</span>
				<span class="label">{label}</span>
			</div>
		{/each}
	</div>
	<p class="when">
		{#if local}
			<time datetime={new Date(releaseAt).toISOString()}>{local}</time>
			<span class="et">{formatClock(releaseAt, ET)} ET</span>
		{:else}
			<time datetime={new Date(releaseAt).toISOString()}>{formatMoment(releaseAt, ET)} ET</time>
		{/if}
	</p>
</div>

<style>
	.digits {
		display: flex;
		gap: clamp(16px, 3.5vw, 48px);
		align-items: flex-end;
	}
	.unit {
		display: grid;
		gap: 8px;
	}
	.n {
		font-family: var(--display);
		font-stretch: var(--display-stretch);
		font-weight: 800;
		font-size: clamp(64px, min(15vw, 22vh), 200px);
		line-height: 0.84;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}
	.label {
		font: 500 12px var(--mono);
		color: var(--muted);
	}
	.when {
		margin-top: 24px;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 20px;
		font: 500 clamp(14px, 1.4vw, 17px) var(--mono);
	}
	.et {
		color: var(--muted);
	}
	@media (max-width: 640px) {
		.digits {
			gap: 14px;
		}
		.n {
			font-size: clamp(48px, 15vw, 72px);
		}
	}
</style>
