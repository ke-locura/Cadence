<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import Badge from '$lib/components/ui/Badge.svelte';
	import { statusMeta, type Project } from '$lib/project/types';
	import { projectEditedLabel, projectFormatLabel, projectTypeLabel } from '$lib/project/library';

	interface Props {
		projects: Project[];
		href: (project: Project) => ResolvedPathname;
		headingId?: string;
	}

	let { projects, href, headingId = 'recent-heading' }: Props = $props();
</script>

{#if projects.length > 0}
	<section class="recent" data-testid="recent-projects" aria-labelledby={headingId}>
		<h2 id={headingId} class="recent__heading">Recent</h2>
		<ul class="recent__list">
			{#each projects as project (project.id)}
				<li>
					<a class="recent__row" href={href(project)}>
						<span class="recent__main">
							<span class="recent__title">{project.title}</span>
							{#if projectFormatLabel(project) !== projectTypeLabel(project)}
								<span class="recent__sub">{projectFormatLabel(project)}</span>
							{/if}
						</span>
						<span class="recent__badges">
							<Badge variant="purple">{projectTypeLabel(project)}</Badge>
							<Badge variant={statusMeta[project.status].badge} dot>
								{statusMeta[project.status].label}
							</Badge>
						</span>
						<span class="recent__edited">{projectEditedLabel(project)}</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.recent__heading {
		font-size: 0.68rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
		margin-bottom: var(--space-3);
	}

	.recent__list {
		display: flex;
		flex-direction: column;
		background: color-mix(in srgb, var(--color-surface-1) 94%, var(--color-background));
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		overflow: hidden;
	}

	.recent__list li + li .recent__row {
		border-top: 1px solid var(--color-border-subtle);
	}

	.recent__row {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		width: 100%;
		min-height: 64px;
		padding: var(--space-3) var(--space-5);
		color: inherit;
		text-align: left;
		background: transparent;
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-enter),
			background-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.recent__row:hover {
		background: var(--color-surface-2);
		transform: translateX(3px);
	}

	.recent__main {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1;
		min-width: 0;
	}

	.recent__title {
		font-size: 0.875rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		color: var(--color-text-primary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.recent__sub {
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.recent__badges {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.recent__edited {
		font-size: 0.75rem;
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	@media (max-width: 720px) {
		.recent__badges {
			display: none;
		}
	}

	@media (max-width: 520px) {
		.recent__edited {
			display: none;
		}
	}
</style>
