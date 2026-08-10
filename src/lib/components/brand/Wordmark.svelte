<script lang="ts">
	/**
	 * The Cadence lockup: the mark, then the name.
	 *
	 * The name is set tight and heavy in Geist, with a hairline optical adjustment
	 * on the leading C so the round letter does not read as a step back from the
	 * flat left edge of the container it sits in. The mark is the shipped logo
	 * asset, sized from the type so the pair scales as one object.
	 */

	import logoUrl from '$lib/logo.png';

	type Size = 'sm' | 'md' | 'lg' | 'xl';

	interface Props {
		size?: Size;
		/** Rendered when the mark sits inside a control that already has a name. */
		decorative?: boolean;
		/** Draws the accent gradient. Reserved for the hero, so it stays special. */
		gradient?: boolean;
		/** Hides the logo, for the places that only want the name as running type. */
		mark?: boolean;
	}

	let { size = 'md', decorative = false, gradient = false, mark = true }: Props = $props();
</script>

<span
	class={['wordmark', `wordmark--${size}`, gradient && 'wordmark--gradient', mark && 'has-mark']}
	role={decorative ? undefined : 'img'}
	aria-label={decorative ? undefined : 'Cadence'}
	aria-hidden={decorative ? 'true' : undefined}
>
	{#if mark}
		<img class="wordmark__mark" src={logoUrl} alt="" width="512" height="512" />
	{/if}<span class="wordmark__name"
		><span class="wordmark__lead">C</span><span class="wordmark__rest">adence</span></span
	>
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

	/* The lockup is a two-child flex so the gap falls between mark and name only.
	   Keeping the name in its own box is what stops the gap opening up inside the
	   word itself. */
	.wordmark.has-mark {
		display: inline-flex;
		align-items: center;
		gap: 0.4em;
	}

	.wordmark__name {
		display: inline-block;
	}

	/* Sized from the type, so the lockup holds its proportions at every size. It
	   runs larger than the cap height on purpose: the mark is a dark diamond and
	   needs the extra area to register against a dark rail. */
	.wordmark__mark {
		flex: none;
		width: 1.5em;
		height: 1.5em;
		object-fit: contain;
		/* The asset's field is a deep indigo that sits within a few points of the
		   dark rail behind it, so the diamond loses its silhouette and only the
		   letterform survives. A small brightness lift restores the edge; the halo
		   is what seats the whole mark in the room. */
		filter: brightness(1.1) saturate(1.06) drop-shadow(0 2px 6px rgb(6 1 16 / 55%))
			drop-shadow(0 0 16px color-mix(in srgb, var(--color-indigo-soft) 60%, transparent));
	}

	/* On paper the mark is already darker than everything around it. */
	:global([data-theme='light']) .wordmark__mark {
		filter: drop-shadow(0 3px 8px rgb(75 0 130 / 26%));
	}

	/* Pulls the round C left so the mark optically aligns with flat-edged
	   neighbours. Without it the wordmark always looks slightly indented. */
	.wordmark__lead {
		margin-left: -0.035em;
	}

	.wordmark.has-mark .wordmark__lead {
		margin-left: 0;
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

	/* A clipped background cannot paint a child image, so a gradient lockup keeps
	   the mark on its own layer. */
	.wordmark--gradient.has-mark {
		background: none;
		color: var(--color-text-primary);
	}

	.wordmark--gradient.has-mark .wordmark__name {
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

	@media (prefers-reduced-motion: no-preference) {
		.wordmark__mark {
			transition: filter var(--motion-duration-panel) var(--motion-ease-standard);
		}
	}
</style>
