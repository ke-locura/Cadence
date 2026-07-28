<script lang="ts">
	/**
	 * The Cadence wordmark. Type only: no icon, no emblem, no badge.
	 *
	 * Set tight and heavy in Geist, with a hairline optical adjustment on the
	 * leading C so the round letter does not read as a step back from the flat
	 * left edge of the container it sits in.
	 */

	type Size = 'sm' | 'md' | 'lg' | 'xl';

	interface Props {
		size?: Size;
		/** Rendered when the mark sits inside a control that already has a name. */
		decorative?: boolean;
		/** Draws the accent gradient. Reserved for the hero, so it stays special. */
		gradient?: boolean;
	}

	let { size = 'md', decorative = false, gradient = false }: Props = $props();
</script>

<span
	class={['wordmark', `wordmark--${size}`, gradient && 'wordmark--gradient']}
	role={decorative ? undefined : 'img'}
	aria-label={decorative ? undefined : 'Cadence'}
	aria-hidden={decorative ? 'true' : undefined}
>
	<span class="wordmark__lead">C</span><span class="wordmark__rest">adence</span>
</span>

<style>
	.wordmark {
		display: inline-block;
		font-family: var(--font-sans);
		font-weight: 620;
		line-height: 1;
		letter-spacing: -0.05em;
		color: var(--color-text-primary);
		white-space: nowrap;
		user-select: none;
	}

	/* Pulls the round C left so the mark optically aligns with flat-edged
	   neighbours. Without it the wordmark always looks slightly indented. */
	.wordmark__lead {
		margin-left: -0.035em;
	}

	.wordmark__rest {
		letter-spacing: -0.052em;
	}

	.wordmark--sm {
		font-size: 0.9375rem;
	}

	.wordmark--md {
		font-size: 1.125rem;
	}

	.wordmark--lg {
		font-size: 1.5rem;
	}

	.wordmark--xl {
		font-size: clamp(2rem, 1.4rem + 2.6vw, 3.25rem);
		letter-spacing: -0.06em;
	}

	.wordmark--gradient {
		background: linear-gradient(
			100deg,
			var(--color-text-primary) 12%,
			var(--color-accent-bright) 54%,
			var(--color-indigo-soft) 92%
		);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}
</style>
