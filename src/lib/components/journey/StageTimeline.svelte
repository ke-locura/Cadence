<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, props, attributes and comments are verbatim from the SSR region. The
	style block is recovered from WritingInsights.CHuR1v6z.css by its
	svelte-1mhv69a scope hash.

	INFERRED, because SSR compilation erases event handlers: the click handler on
	`.timeline__node`. The artifact proves the state exists and what reads it, since
	the button carries `aria-expanded={opened === step}` and the note renders on
	`opened === step && reached`, so a toggle is the only shape that satisfies both.
	The handler body is the one inference in this file and is marked here rather
	than presented as recovered.
-->
<script lang="ts">
	import {
		PRODUCTION_STAGES,
		STAGE_DESCRIPTIONS,
		STAGE_LABELS,
		stageIndex,
		type ProductionStage
	} from '$lib/craft/stages';
	import { relativeTime } from '$lib/project/types';

	interface Props {
		stage: ProductionStage;
		/** When each stage was reached. Missing means it was never recorded. */
		reachedAt: (stage: ProductionStage) => string | null;
	}

	let { stage, reachedAt }: Props = $props();

	const current = $derived(stageIndex(stage));

	let opened = $state<ProductionStage | null>(null);
</script>

<section class="timeline" aria-label="Production journey">
	<ol class="timeline__track">
		{#each PRODUCTION_STAGES as step, index (step)}
			{@const reached = reachedAt(step)}
			{@const state = index < current ? 'past' : index === current ? 'current' : 'ahead'}
			<li class="timeline__step" data-state={state}>
				{#if reached}
					<button
						type="button"
						class="timeline__node"
						data-cds-bespoke="timeline node: a dot over a label, not a control with control metrics"
						aria-expanded={opened === step}
						onclick={() => (opened = opened === step ? null : step)}
					>
						<span class="timeline__dot" aria-hidden="true"></span>
						<span class="timeline__label">{STAGE_LABELS[step]}</span>
					</button>
				{:else}
					<span class="timeline__static">
						<span class="timeline__dot" aria-hidden="true"></span>
						<span class="timeline__label">{STAGE_LABELS[step]}</span>
					</span>
				{/if}
				{#if opened === step && reached}
					<p class="timeline__note">
						{STAGE_DESCRIPTIONS[step]} Reached {relativeTime(reached).toLowerCase()}.
					</p>
				{/if}
			</li>
		{/each}
	</ol>
</section>

<style>
	.timeline {
		overflow-x: auto;
		padding-bottom: var(--space-2);
	}

	.timeline__track {
		display: flex;
		align-items: flex-start;
		gap: var(--space-1);
		min-width: min-content;
	}

	.timeline__step {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		flex: none;
	}

	.timeline__step:not(:last-child)::after {
		content: '';
		position: absolute;
		top: 15px;
		left: calc(50% + var(--space-3));
		right: calc(-50% + var(--space-3));
		height: 1px;
		background: var(--color-border-default);
		transition: background-color var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.timeline__step[data-state='past']:not(:last-child)::after {
		background: var(--color-accent-muted);
	}

	.timeline__node,
	.timeline__static {
		display: inline-flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		min-width: 0;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-sm);
		background: none;
		color: inherit;
	}

	.timeline__node:focus-visible {
		outline: none;
		box-shadow: var(--shadow-focus);
	}

	.timeline__static {
		color: var(--color-text-muted);
	}

	.timeline__dot {
		width: 10px;
		height: 10px;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		transition:
			background-color var(--motion-duration-standard) var(--motion-ease-standard),
			border-color var(--motion-duration-standard) var(--motion-ease-standard),
			transform var(--motion-duration-standard) var(--motion-ease-settle);
	}

	.timeline__step[data-state='past'] .timeline__dot {
		background: var(--color-accent-muted);
		border-color: var(--color-accent-muted);
	}

	.timeline__step[data-state='current'] .timeline__dot {
		background: var(--color-accent);
		border-color: var(--color-accent-bright);
		box-shadow: var(--glow-accent);
		transform: scale(1.35);
	}

	.timeline__label {
		font-size: var(--text-3xs);
		letter-spacing: 0.04em;
		white-space: nowrap;
	}

	.timeline__step[data-state='current'] .timeline__label {
		color: var(--color-text-primary);
		font-weight: var(--weight-semibold);
	}

	.timeline__note {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 1;
		width: max-content;
		max-width: 22rem;
		margin-top: var(--space-1);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-3);
		box-shadow: var(--shadow-card);
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
		text-wrap: pretty;
	}

	@media (prefers-reduced-motion: reduce) {
		.timeline__dot,
		.timeline__step::after {
			transition-duration: 0s;
		}
	}
</style>
