<script lang="ts">
	interface Props {
		label: string;
		on: boolean;
		detail?: string | null;
		disabled?: boolean;
		type?: 'button' | 'submit';
		onclick?: () => void;
	}
	let { label, on, detail = null, disabled = false, type = 'button', onclick }: Props = $props();
</script>

<button class="switch" {type} aria-pressed={on} {disabled} {onclick}>
	<span class="label">{label}</span>
	{#if detail}<span class="detail">{detail}</span>{/if}
	<span class="track" aria-hidden="true"><i></i></span>
</button>

<style>
	.switch {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 44px;
		padding: 8px 0;
		border: 0;
		background: none;
		color: inherit;
		font: 500 15px var(--mono);
		text-align: left;
		cursor: pointer;
	}
	.switch:disabled {
		cursor: default;
		opacity: 0.6;
	}
	.switch:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
		border-radius: 4px;
	}
	.detail {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 13px;
	}
	.track {
		flex: none;
		margin-left: auto;
		width: 40px;
		height: 22px;
		border-radius: 11px;
		border: 1px solid var(--muted);
		position: relative;
		transition: background 0.2s var(--ease), border-color 0.2s var(--ease);
	}
	.track i {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: var(--muted);
		transition: transform 0.2s var(--ease), background 0.2s var(--ease);
	}
	[aria-pressed='true'] .track {
		background: var(--add);
		border-color: var(--add);
	}
	[aria-pressed='true'] .track i {
		background: var(--ink);
		transform: translateX(18px);
	}
	@media (prefers-reduced-motion: reduce) {
		.track,
		.track i {
			transition: none;
		}
	}
</style>
