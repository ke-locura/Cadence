<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, props and comments are verbatim from the SSR region. The style block is
	recovered from WritingInsights.CHuR1v6z.css by its svelte-1ilq5ei scope hash.

	This component does NOT import LinkButton. LinkButton shares the same rolldown
	chunk, which is a bundling artifact rather than a dependency.
-->
<script lang="ts">
	import type { CraftInsight } from '$lib/craft/insights';

	interface Props {
		insights: CraftInsight[];
		/** False while the screenplay has too little history to compare against. */
		hasEnoughHistory?: boolean;
	}

	let { insights, hasEnoughHistory = true }: Props = $props();
</script>

<section class="insights" aria-labelledby="writing-insights-heading">
	<h3 id="writing-insights-heading" class="insights__heading">Observations</h3>
	{#if insights.length > 0}
		<ul class="insights__list">
			{#each insights as insight (insight.id)}
				<li class="insights__item">{insight.text}</li>
			{/each}
		</ul>
	{:else}
		<p class="insights__empty">
			{hasEnoughHistory
				? 'Nothing has changed enough to be worth noting.'
				: 'Observations begin after a few sessions of history.'}
		</p>
	{/if}
</section>

<style>
	.insights {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.insights__heading {
		font-size: var(--text-3xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.insights__list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.insights__item,
	.insights__empty {
		font-size: var(--text-sm);
		line-height: 1.5;
		color: var(--color-text-secondary);
		text-wrap: pretty;
		animation: insight-in var(--motion-duration-standard) var(--motion-ease-enter) both;
	}

	.insights__empty {
		color: var(--color-text-muted);
	}

	@keyframes insight-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.insights__item,
		.insights__empty {
			animation-duration: 0s;
		}
	}
</style>
