<script lang="ts">
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import {
		HEALTH_CATEGORIES,
		HEALTH_CATEGORY_LABELS,
		type HealthCategory
	} from '$lib/story/health';
	import type { StoryRef } from '$lib/story/types';

	/**
	 * Story health.
	 *
	 * Categories, not a score. Every row names a specific thing and says what was
	 * observed about it; none of them says the screenplay is good or bad, because
	 * that is not a fact software has access to.
	 *
	 * An empty category is shown as empty rather than hidden, so a writer can see
	 * that the check ran and found nothing - which is different from the check
	 * not existing.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
	}

	let { story, ongoto, onopen }: Props = $props();

	const report = $derived(story.health);
	let active = $state<HealthCategory | 'all'>('all');

	const findings = $derived(active === 'all' ? report.findings : report.byCategory[active]);

	const usedCategories = $derived(
		HEALTH_CATEGORIES.filter((category) => report.counts[category] > 0).length
	);

	function open(ref: StoryRef | null): void {
		if (!ref) return;
		onopen(ref);
		if (ref.kind === 'scene') ongoto(ref.id);
	}
</script>

<div class="health">
	<header class="health__head">
		<h2>Story health</h2>
		<p>
			{report.total === 0
				? 'Nothing to point out. Every check ran and found nothing worth interrupting you for.'
				: `${report.total} ${report.total === 1 ? 'observation' : 'observations'} across ${usedCategories} ${
						usedCategories === 1 ? 'category' : 'categories'
					}. None of this is a verdict on the writing.`}
		</p>
	</header>

	<nav class="filters" aria-label="Health categories">
		<button
			type="button"
			class="filter"
			class:is-active={active === 'all'}
			onclick={() => (active = 'all')}
		>
			<span class="filter__count">{report.total}</span>
			<span class="filter__label">Everything</span>
		</button>
		{#each HEALTH_CATEGORIES as category (category)}
			<button
				type="button"
				class="filter"
				class:is-active={active === category}
				class:is-empty={report.counts[category] === 0}
				onclick={() => (active = category)}
			>
				<span class="filter__count">{report.counts[category]}</span>
				<span class="filter__label">{HEALTH_CATEGORY_LABELS[category]}</span>
			</button>
		{/each}
	</nav>

	{#if findings.length === 0}
		<p class="empty">Nothing in this category.</p>
	{:else}
		<ul class="findings">
			{#each findings as finding (finding.id)}
				<li class="finding" class:is-attention={finding.severity === 'attention'}>
					<div class="finding__mark" aria-hidden="true"></div>
					<div class="finding__body">
						<span class="finding__category">{HEALTH_CATEGORY_LABELS[finding.category]}</span>
						<h3 class="finding__title">{finding.title}</h3>
						<p class="finding__detail">{finding.detail}</p>
						<div class="finding__actions">
							{#if finding.subject}
								<button type="button" class="pill" onclick={() => open(finding.subject)}>
									Open {story.graph.resolve(finding.subject)?.title ?? 'it'}
								</button>
							{/if}
							{#if finding.dependencyId}
								<button
									type="button"
									class="pill"
									onclick={() =>
										void story.setDependencyStatus(finding.dependencyId ?? '', 'intentional')}
								>
									Mark intentional
								</button>
								<button
									type="button"
									class="pill"
									onclick={() =>
										void story.setDependencyStatus(finding.dependencyId ?? '', 'dismissed')}
								>
									Dismiss
								</button>
							{/if}
						</div>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.health {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-5);
		max-width: 900px;
	}

	.health__head h2 {
		font-size: 1.125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.health__head p {
		max-width: 68ch;
		margin-top: var(--space-2);
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.filter {
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding: var(--space-2) var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		text-align: left;
	}

	.filter.is-active {
		border-color: var(--color-accent);
	}

	/*
	 * An empty category is shown quietly, but never by fading the whole chip:
	 * opacity on text is the fastest way to push a label under the contrast
	 * threshold. The count carries the emphasis instead, so "nothing here" reads
	 * as quiet while the category name stays fully legible.
	 */
	.filter.is-empty {
		background: transparent;
	}

	.filter__count {
		font-size: 1rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.filter.is-empty .filter__count {
		color: var(--color-text-muted);
	}

	.filter__label {
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.empty {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.findings {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.finding {
		display: flex;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.finding__mark {
		flex: none;
		width: 3px;
		border-radius: 2px;
		background: var(--color-border-strong);
	}

	.finding.is-attention .finding__mark {
		background: var(--color-warning);
	}

	.finding__category {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.finding__title {
		margin-top: 2px;
		font-size: 0.875rem;
		font-weight: 500;
		line-height: 1.4;
		color: var(--color-text-primary);
	}

	.finding__detail {
		max-width: 72ch;
		margin-top: var(--space-1);
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.finding__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}

	.pill {
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.pill:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}
</style>
