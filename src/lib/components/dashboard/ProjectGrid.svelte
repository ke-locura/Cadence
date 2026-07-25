<script lang="ts">
	import ProjectCard from './ProjectCard.svelte';
	import EmptyState from './EmptyState.svelte';
	import type { Project } from '$lib/data/projects';

	interface Props {
		projects: Project[];
		onOpen?: (project: Project) => void;
	}

	let { projects, onOpen }: Props = $props();
</script>

{#if projects.length === 0}
	<EmptyState />
{:else}
	<ul class="grid">
		{#each projects as project (project.id)}
			<li>
				<ProjectCard {project} {onOpen} />
			</li>
		{/each}
	</ul>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-4);
	}

	@media (min-width: 640px) {
		.grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	@media (min-width: 1280px) {
		.grid {
			grid-template-columns: repeat(3, 1fr);
		}
	}
</style>
