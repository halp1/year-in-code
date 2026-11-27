<script lang="ts">
	import type { CardProps } from '../props.ts';

	let { data, owner, reposUrl }: CardProps = $props();
</script>

<div class="wrap">
	<h1 class="big title rise">0 commits</h1>
	{#if owner}
		<p class="lede rise" style:--i={1}>None of your selected repos had commits by you in {data.year}.</p>
		{#if reposUrl}<a class="again rise" style:--i={2} href={reposUrl}>Choose repos on GitHub</a>{/if}
	{:else}
		<p class="lede rise" style:--i={1}>Nothing to show for {data.year}.</p>
	{/if}
</div>
