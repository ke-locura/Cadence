<script lang="ts">
	import { projectsRoute } from '$lib/navigation/routes';

	// `load` in +page.ts always redirects, so this renders only if a client has
	// JavaScript disabled and the redirect response was not followed. The link
	// keeps that case navigable instead of blank.
</script>

<svelte:head>
	<title>Cadence</title>
</svelte:head>

<main class="root">
	<a href={projectsRoute()}>Continue to your projects</a>
</main>

<style>
	.root {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100dvh;
		padding: var(--space-8);
		color: var(--color-accent-bright);
		font-size: 0.9375rem;
	}
</style>
