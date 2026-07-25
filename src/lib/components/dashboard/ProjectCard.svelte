<script lang="ts">
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
	import {
		formatCardLabel,
		relativeTime,
		runtimeLabel,
		statusMeta,
		type Project
	} from '$lib/project/types';
	import { safeViewTransitionName } from '$lib/util/view-transitions';

	interface Props {
		project: Project;
		onOpen?: (project: Project) => void;
	}

	let { project, onOpen }: Props = $props();

	const status = $derived(statusMeta[project.status]);
	const format = $derived(formatCardLabel[project.format]);
	const runtime = $derived(runtimeLabel(project.estimatedRuntimeMinutes));
	const lastEdited = $derived(relativeTime(project.updatedAt));
	const transitionName = $derived(safeViewTransitionName('cadence-project-card', project.id));
</script>

<Card variant="interactive">
	<article class="pcard" style={`view-transition-name:${transitionName}`}>
		<div class="pcard__head">
			<CadenceLogo size="compact" decorative />
			<h3 class="pcard__title">
				<button type="button" class="pcard__open" onclick={() => onOpen?.(project)}>
					{project.title}
				</button>
			</h3>
		</div>

		<p class="pcard__format">{format}</p>

		<details class="pcard__details">
			<summary>Details</summary>
			<dl class="pcard__meta">
				<div class="pcard__meta-item">
					<dt>Pages</dt>
					<dd>{project.pageCount}</dd>
				</div>
				<div class="pcard__meta-item">
					<dt>Runtime</dt>
					<dd>{runtime}</dd>
				</div>
				<div class="pcard__meta-item">
					<dt>Edited</dt>
					<dd>{lastEdited}</dd>
				</div>
			</dl>
		</details>

		<div class="pcard__footer">
			<Badge variant={status.badge} dot>{status.label}</Badge>
		</div>
	</article>
</Card>

<style>
	.pcard {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
	}

	.pcard__head {
		display: flex;
		align-items: flex-start;
		justify-content: flex-start;
		gap: var(--space-2);
	}

	.pcard__title {
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: -0.02em;
		min-width: 0;
	}

	/* Stretch the title button across the whole card so the entire surface is clickable,
	   while the overflow button stays above it via its own stacking context. */
	.pcard__open {
		display: block;
		width: 100%;
		text-align: left;
		color: inherit;
		background: transparent;
	}

	.pcard__open::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-lg);
	}

	.pcard__format {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
		margin-top: -6px;
	}

	.pcard__meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		padding-top: var(--space-3);
	}

	.pcard__details {
		position: relative;
		z-index: 1;
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.pcard__details summary {
		width: fit-content;
		cursor: pointer;
		font-weight: 600;
	}

	.pcard__meta-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.pcard__meta-item dt {
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.pcard__meta-item dd {
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-primary);
	}

	.pcard__footer {
		display: flex;
		align-items: center;
	}
</style>
