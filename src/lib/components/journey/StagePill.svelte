<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, props and comments are verbatim from the SSR region. The style block is
	recovered from StagePill.DHx1Y1mi.css by its svelte-1qs73gq scope hash; the
	minifier reordered declarations within each rule, so only that ordering differs.
-->
<script lang="ts">
	import { STAGE_LABELS, stageBand, type ProductionStage } from '$lib/craft/stages';

	interface Props {
		stage: ProductionStage;
		/** `sm` on a library card, `md` where the stage is the subject. */
		size?: 'sm' | 'md';
	}

	let { stage, size = 'sm' }: Props = $props();

	const band = $derived(stageBand(stage));
</script>

<span class={`stage-pill stage-pill--${size}`} data-band={band} data-testid="stage-pill">
	{STAGE_LABELS[stage]}
</span>

<style>
	.stage-pill {
		display: inline-flex;
		align-items: center;
		flex: none;
		white-space: nowrap;
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.stage-pill--sm {
		padding: var(--space-0-5) var(--space-2);
		font-size: var(--text-3xs);
	}

	.stage-pill--md {
		padding: var(--space-1) var(--space-3);
		font-size: var(--text-2xs);
	}

	.stage-pill[data-band='revising'] {
		border-color: var(--color-border-strong);
		color: var(--color-text-primary);
	}

	.stage-pill[data-band='final'] {
		border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-default));
		background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-2));
		color: var(--color-accent-bright);
	}
</style>
