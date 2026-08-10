<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import Pin from '@lucide/svelte/icons/pin';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import ProjectCardMenu from './ProjectCardMenu.svelte';
	import type { ProjectCardAction } from './card-actions';
	import { statusMeta, type Project } from '$lib/project/types';
	import {
		isPinned,
		projectEditedLabel,
		projectFormatLabel,
		projectProgressLabel,
		projectTypeLabel
	} from '$lib/project/library';
	import { safeViewTransitionName } from '$lib/util/view-transitions';

	interface Props {
		project: Project;
		/**
		 * Where the card opens. A real href, so Enter, middle-click and back all
		 * work. Null for trashed projects, which must be restored before they
		 * open: a card in the trash is a record, not a door.
		 */
		href: ResolvedPathname | null;
		/** Only the actions that are actually supported; an empty list hides the menu. */
		actions?: ProjectCardAction[];
		/** Position in the grid, used to stagger entry. */
		index?: number;
	}

	let { project, href, actions = [], index = 0 }: Props = $props();

	const status = $derived(statusMeta[project.status]);
	const pinned = $derived(isPinned(project));
	const typeLabel = $derived(projectTypeLabel(project));
	/**
	 * The format only earns a line when it says something the type badge does
	 * not. A blank screenplay's format *is* "Screenplay", and printing that twice
	 * makes the card look padded rather than informative.
	 */
	const formatLabel = $derived(projectFormatLabel(project));
	const showsFormat = $derived(formatLabel !== typeLabel);
	const progress = $derived(projectProgressLabel(project));
	const lastEdited = $derived(projectEditedLabel(project));

	/**
	 * Shared with the project header, so opening a card morphs the title into
	 * place instead of the two views cross-fading.
	 */
	const transitionName = $derived(safeViewTransitionName('cadence-project-card', project.id));

	/** How full the page is against a 110-page feature, clamped for shorts. */
	const fill = $derived(Math.min(1, project.pageCount / 110));
</script>

<Card variant="interactive" class="motion-rise" style={`--motion-index:${index}`}>
	<article
		class="pcard"
		data-testid="project-card"
		style={`view-transition-name:${transitionName}`}
	>
		<div class="pcard__head">
			<div class="pcard__heading">
				<h3 class="pcard__title">
					{#if href}
						<a class="pcard__open" data-testid="project-card-open" {href}>{project.title}</a>
					{:else}
						<span class="pcard__name">{project.title}</span>
					{/if}
					{#if pinned}
						<span class="pcard__pin" title="Pinned">
							<Pin size={13} aria-hidden="true" />
							<span class="sr-only">Pinned</span>
						</span>
					{/if}
				</h3>
				{#if showsFormat}
					<p class="pcard__format">{formatLabel}</p>
				{/if}
			</div>
			<ProjectCardMenu projectTitle={project.title} {actions} />
		</div>

		<div class="pcard__badges">
			<Badge variant="purple">{typeLabel}</Badge>
			<Badge variant={status.badge} dot>{status.label}</Badge>
		</div>

		<div class="pcard__progress" aria-hidden="true">
			<span class="pcard__progress-fill" style={`width:${Math.max(fill * 100, 2)}%`}></span>
		</div>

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
	</article>
</Card>

<style>
	/* More air inside, so the card reads as an object holding a title rather than
	   a tile packed with metadata. */
	.pcard {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-4);
		min-height: 248px;
		padding: var(--space-8);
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
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		font-size: 1.5rem;
		font-weight: var(--weight-semibold);
		line-height: 1.1;
		letter-spacing: -0.045em;
		min-width: 0;
	}

	.pcard__name {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--color-text-primary);
	}

	.pcard__pin {
		flex-shrink: 0;
		display: inline-flex;
		align-self: center;
		color: var(--color-accent-bright);
	}

	/* Stretches the open link across the whole card so the entire surface is
	   clickable, while the actions menu stays above it in its own layer. */
	.pcard__open {
		display: block;
		color: inherit;
		overflow: hidden;
		text-overflow: ellipsis;
		transition: color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.pcard__open::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-2xl);
	}

	.pcard:hover .pcard__open {
		color: var(--color-accent-bright);
	}

	.pcard__format {
		margin-top: 3px;
		font-size: var(--text-xs);
		letter-spacing: 0.02em;
		color: var(--color-text-muted);
	}

	.pcard__badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	/* A quiet sense of how far along the draft is, without claiming a target the
	   writer never set. */
	.pcard__progress {
		width: 100%;
		height: 3px;
		margin-top: auto;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.pcard__progress-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--color-indigo), var(--color-accent));
		transition: width var(--motion-duration-slow) var(--motion-ease-enter);
	}

	.pcard__meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
	}

	.pcard__meta-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.pcard__meta-item dt {
		font-size: 0.625rem;
		text-transform: uppercase;
		letter-spacing: 0.07em;
		color: var(--color-text-muted);
	}

	.pcard__meta-item dd {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--color-text-primary);
	}
</style>
