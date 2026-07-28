<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import ProjectCardMenu from './ProjectCardMenu.svelte';
	import type { ProjectCardAction } from './card-actions';
	import { statusMeta, type Project } from '$lib/project/types';
	import {
		projectEditedLabel,
		projectFormatLabel,
		projectProgressLabel,
		projectTypeLabel
	} from '$lib/project/library';
	import { safeViewTransitionName } from '$lib/util/view-transitions';

	interface Props {
		project: Project;
		/** Where the card opens. A real href, so Enter, middle-click and back all work. */
		href: ResolvedPathname;
		/** Only the actions that are actually supported; an empty list hides the menu. */
		actions?: ProjectCardAction[];
	}

	let { project, href, actions = [] }: Props = $props();

	const status = $derived(statusMeta[project.status]);
	const typeLabel = $derived(projectTypeLabel(project));
	const formatLabel = $derived(projectFormatLabel(project));
	const progress = $derived(projectProgressLabel(project));
	const lastEdited = $derived(projectEditedLabel(project));
	const transitionName = $derived(safeViewTransitionName('cadence-project-card', project.id));
</script>

<Card variant="interactive">
	<article
		class="pcard"
		data-testid="project-card"
		style={`view-transition-name:${transitionName}`}
	>
		<div class="pcard__head">
			<div class="pcard__heading">
				<h3 class="pcard__title">
					<a class="pcard__open" data-testid="project-card-open" {href}>{project.title}</a>
				</h3>
				<p class="pcard__format">{formatLabel}</p>
			</div>
			<ProjectCardMenu projectTitle={project.title} {actions} />
		</div>

		<Badge variant="purple">{typeLabel}</Badge>

		<dl class="pcard__meta">
			<div class="pcard__meta-item">
				<dt>Progress</dt>
				<dd>{progress}</dd>
			</div>
			<div class="pcard__meta-item">
				<dt>Edited</dt>
				<dd>{lastEdited}</dd>
			</div>
		</dl>

		<div class="pcard__footer">
			<Badge variant={status.badge} dot>{status.label}</Badge>
		</div>
	</article>
</Card>

<style>
	.pcard {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		min-height: 198px;
		padding: var(--space-5);
	}

	.pcard__head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-2);
		width: 100%;
	}

	.pcard__heading {
		min-width: 0;
	}

	.pcard__title {
		font-size: 1.08rem;
		font-weight: 620;
		letter-spacing: -0.035em;
		min-width: 0;
	}

	/* Stretch the open link across the whole card so the entire surface is clickable,
	   while the actions menu stays above it via its own stacking context. */
	.pcard__open {
		display: block;
		color: inherit;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.pcard__open::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-lg);
	}

	.pcard__format {
		margin-top: 2px;
		font-size: 0.76rem;
		letter-spacing: 0.02em;
		color: var(--color-text-muted);
	}

	.pcard__meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
		margin-top: auto;
	}

	.pcard__meta-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.pcard__meta-item dt {
		font-size: 0.64rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.pcard__meta-item dd {
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.pcard__footer {
		display: flex;
		align-items: center;
	}
</style>
