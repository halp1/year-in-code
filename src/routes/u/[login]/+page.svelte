<script lang="ts">
	import Deck from '$lib/deck/Deck.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const title = $derived(`@${data.login}'s ${data.data.year} in code`);
</script>

<svelte:head>
	<title>{title}</title>
	<meta property="og:title" content={title} />
	<meta property="og:type" content="website" />
	<meta property="og:image" content={data.ogImage} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:image" content={data.ogImage} />
</svelte:head>

<Deck data={data.data} owner={false} login={data.login} />
