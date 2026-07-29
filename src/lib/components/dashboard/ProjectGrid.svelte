<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import ProjectCard from './ProjectCard.svelte';
	import type { ProjectCardAction } from './card-actions';
	import type { Project } from '$lib/project/types';

	interface Props {
		projects: Project[];
		/** Null for projects that must not open from here, such as trashed ones. */
		href: (project: Project) => ResolvedPathname | null;
		actions?: (project: Project) => ProjectCardAction[];
	}

	let { projects, href, actions }: Props = $props();
</script>

<ul class="grid">
	{#each projects as project, index (project.id)}
		<li>
			<ProjectCard {project} href={href(project)} actions={actions?.(project) ?? []} {index} />
		</li>
	{/each}
</ul>

<style>
	.grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-5);
	}

	@media (min-width: 720px) {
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
