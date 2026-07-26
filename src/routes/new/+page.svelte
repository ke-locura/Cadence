<script lang="ts">
	import { goto } from '$app/navigation';
	import { projectOpenRoute, projectsRoute } from '$lib/navigation/routes';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
	import CreateProjectDialog from '$lib/components/project/CreateProjectDialog.svelte';
	import type { Project } from '$lib/project/types';
	import { runViewTransition } from '$lib/util/view-transitions';

	function onProjectCreated(project: Project): void {
		void runViewTransition(() => goto(projectOpenRoute(project.id)));
	}

	function onClose(): void {
		void runViewTransition(() => goto(projectsRoute()));
	}
</script>

<svelte:head>
	<title>New Screenplay · Cadence</title>
	<meta name="description" content="Start a new Cadence screenplay." />
</svelte:head>

<main class="home">
	<div class="home__composition">
		<header class="home__hero">
			<CadenceLogo />
			<h1 class="home__title">New screenplay</h1>
			<p class="home__subtitle">Name your screenplay and choose a writing view.</p>
		</header>
	</div>
</main>

<CreateProjectDialog onclose={onClose} oncreate={onProjectCreated} />

<style>
	.home {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--color-background);
		padding: var(--space-4) var(--space-8) var(--space-8);
	}

	.home__composition {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: clamp(var(--space-8), 5vh, var(--space-12));
		max-width: 1240px;
		width: 100%;
		margin: 0 auto;
		padding-bottom: var(--space-8);
	}

	.home__hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: var(--space-3);
	}

	.home__title {
		font-size: clamp(1.75rem, 3vw, 2.5rem);
		font-weight: 600;
		letter-spacing: -0.03em;
	}

	.home__subtitle {
		font-size: 1rem;
		color: var(--color-text-secondary);
	}
</style>
