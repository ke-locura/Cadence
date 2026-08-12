<script lang="ts">
	import { elementLabel, type Detection, type ElementType } from '$lib/screenplay';

	/**
	 * What the current line is, in the margin.
	 *
	 * Two states, and the difference between them is the whole design.
	 *
	 * Ordinarily it names the current element and nothing else. It is a label a
	 * writer can glance at without reading, which is why it sits in the margin at
	 * low contrast and never moves: a control that appears and disappears in the
	 * corner of your eye while you write is worse than no control.
	 *
	 * When Cadence reads the line as something other than what it is set to, and
	 * is not sure enough to change it, the label becomes a button offering the
	 * change. That is the only moment it asks for attention, and it is the moment
	 * a writer has typed a slugline into an action block and would rather know.
	 *
	 * It is positioned absolutely inside the page and reserves no space, so
	 * nothing about it can move the text. Advisory only: it never applies anything
	 * on its own.
	 */

	interface Props {
		/** The type the block is actually set to. */
		current: ElementType;
		/** What the line reads as. Null while there is nothing to say. */
		detection: Detection | null;
		/** Apply the detected type. The writer's decision, never automatic. */
		onapply: (type: ElementType) => void;
		/** The chord that cycles element type, shown as the keyboard route. */
		overrideHint: string;
	}

	let { current, detection, onapply, overrideHint }: Props = $props();

	/**
	 * Only offer a change that is worth making.
	 *
	 * A `weak` reading is a guess, and a margin that flickers a suggestion at
	 * every line in capitals would train the writer to ignore it. Strong readings
	 * are already applied on Enter, so what is left to offer is the middle:
	 * `likely`, and only when it disagrees with the current type.
	 */
	const suggestion = $derived(
		detection && detection.confidence === 'likely' && detection.type !== current ? detection : null
	);
</script>

<div class="indicator" class:indicator--offering={suggestion !== null}>
	{#if suggestion}
		<button
			type="button"
			class="indicator__offer"
			onclick={() => onapply(suggestion.type)}
			title={`${suggestion.reason}. ${overrideHint} also cycles the element type.`}
		>
			<span class="indicator__arrow" aria-hidden="true">→</span>
			<span>Make this {elementLabel(suggestion.type)}</span>
		</button>
	{:else}
		<span class="indicator__label">{elementLabel(current)}</span>
	{/if}
</div>

<style>
	/*
	 * Absolute, and reserving no space in the flow. The page must lay out
	 * identically whether this is showing a label, an offer, or nothing.
	 */
	.indicator {
		position: absolute;
		top: var(--space-3);
		right: var(--space-4);
		z-index: 2;
		pointer-events: none;
		font-size: var(--text-2xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		opacity: 0.55;
		transition: opacity var(--motion-duration-standard) var(--motion-ease-standard);
	}

	/* Quiet until it has something to say, and only then fully legible. */
	.indicator--offering {
		pointer-events: auto;
		opacity: 1;
	}

	.indicator__label {
		font-variant-numeric: tabular-nums;
	}

	.indicator__offer {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
		font: inherit;
		letter-spacing: inherit;
		text-transform: inherit;
		cursor: pointer;
		transition:
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.indicator__offer:hover,
	.indicator__offer:focus-visible {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.indicator__arrow {
		color: var(--color-accent-bright);
	}

	@media (prefers-reduced-motion: reduce) {
		.indicator,
		.indicator__offer {
			transition: none;
		}
	}
</style>
