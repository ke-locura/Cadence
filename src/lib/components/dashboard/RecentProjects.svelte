<script lang="ts">
	import Badge from '$lib/components/ui/Badge.svelte';
	import {
		formatCardLabel,
		relativeTime,
		runtimeLabel,
		statusMeta,
		type Project
	} from '$lib/project/types';

	interface Props {
		projects: Project[];
		onOpen?: (project: Project) => void;
	}

	let { projects, onOpen }: Props = $props();
</script>

{#if projects.length > 0}
	<section class="recent" aria-labelledby="recent-heading">
		<h2 id="recent-heading" class="recent__heading">Recent</h2>
		<ul class="recent__list">
			{#each projects as project (project.id)}
				<li>
					<button type="button" class="recent__row" onclick={() => onOpen?.(project)}>
						<span class="recent__main">
							<span class="recent__title">{project.title}</span>
							<span class="recent__sub">
								{formatCardLabel[project.format]} · {runtimeLabel(project.estimatedRuntimeMinutes)}
							</span>
						</span>
						<span class="recent__badge">
							<Badge variant={statusMeta[project.status].badge} dot>
								{statusMeta[project.status].label}
							</Badge>
						</span>
						<span class="recent__edited">{relativeTime(project.updatedAt)}</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.recent__heading {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
		margin-bottom: var(--space-3);
	}

	.recent__list {
		display: flex;
		flex-direction: column;
		background: var(--color-surface-1);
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
		min-height: 56px;
		padding: var(--space-3) var(--space-4);
		text-align: left;
		background: transparent;
		transition: background-color 0.15s ease;
	}

	.recent__row:hover {
		background: var(--color-surface-2);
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

	.recent__edited {
		font-size: 0.75rem;
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	@media (max-width: 520px) {
		.recent__edited {
			display: none;
		}
	}
</style>
