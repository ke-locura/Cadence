<script lang="ts">
	import './layout.css';
	import icon from '$lib/assets/icon.png';
	import '$lib/styles/globals.css';
	import '$lib/styles/typography.css';
	import '$lib/styles/theme.css';
	import '$lib/styles/tokens.css';
	import '$lib/styles/motion.css';
	import '$lib/styles/screenplay.css';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" type="image/png" href={icon} />
	<link rel="apple-touch-icon" href={icon} />
	<meta name="application-name" content="Cadence" />
	<meta name="theme-color" content="#08080a" />
</svelte:head>
{@render children()}
