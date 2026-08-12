<script lang="ts">
	import { goto } from '$app/navigation';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import CreateProjectDialog from '$lib/components/project/CreateProjectDialog.svelte';
	import { projectOpenRoute, projectsRoute } from '$lib/navigation/routes';
	import type { Project } from '$lib/project/types';
	import { runViewTransition } from '$lib/util/view-transitions';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	function onProjectCreated(project: Project): void {
		void runViewTransition(() => goto(projectOpenRoute(project.id)));
	}

	function onClose(): void {
		void runViewTransition(() => goto(projectsRoute()));
	}
</script>

<svelte:head>
	<title>New Screenplay · Cadence</title>
	<meta name="description" content="Start a new local-first Cadence screenplay." />
</svelte:head>

<main class="create-page">
	<header class="create-page__hero">
		<Wordmark size="lg" decorative />
		<h1>New screenplay</h1>
		<p>Name your screenplay and choose a writing view.</p>
	</header>
</main>

<CreateProjectDialog onclose={onClose} oncreate={onProjectCreated} initialFormat={data.format} />

<style>
	.create-page {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: var(--space-8);
	}

	.create-page__hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-3);
		text-align: center;
	}

	.create-page__hero h1 {
		font-size: clamp(1.75rem, 3vw, 2.5rem);
		font-weight: 600;
		letter-spacing: -0.03em;
	}

	.create-page__hero p {
		color: var(--color-text-secondary);
	}
</style>
