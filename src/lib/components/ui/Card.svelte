<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	/**
	 * A card is a lit object, not a bordered div. Three things do that work: a
	 * top sheen, an elevation that grows on hover, and a soft accent bloom that
	 * fades in behind the surface so the lift has a light source.
	 */

	type Variant = 'default' | 'interactive' | 'selected';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		variant?: Variant;
		children: Snippet;
	}

	let { variant = 'default', class: className, children, ...rest }: Props = $props();
</script>

<div class={['card', `card--${variant}`, className]} {...rest}>
	<span class="card__bloom" aria-hidden="true"></span>
	<div class="card__content">{@render children()}</div>
</div>

<style>
	.card {
		position: relative;
		isolation: isolate;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-1), var(--sheen);
	}

	.card__content {
		position: relative;
		z-index: 1;
		height: 100%;
	}

	/* Sits behind the content inside the rounded clip and only becomes visible on
	   hover. Animating opacity alone keeps it off the layout path. */
	.card__bloom {
		position: absolute;
		inset: -1px;
		z-index: 0;
		border-radius: inherit;
		opacity: 0;
		background: radial-gradient(
			120% 90% at 50% 0%,
			color-mix(in srgb, var(--color-accent) 20%, transparent),
			transparent 62%
		);
		transition: opacity var(--motion-duration-panel) var(--motion-ease-standard);
	}

	.card--interactive {
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.card--interactive:hover,
	.card--interactive:focus-within {
		transform: translateY(-4px);
		border-color: color-mix(in srgb, var(--color-accent) 40%, var(--color-border-default));
		box-shadow: var(--elevation-3), var(--sheen-strong);
	}

	.card--interactive:hover .card__bloom,
	.card--interactive:focus-within .card__bloom {
		opacity: 1;
	}

	.card--interactive:active {
		transform: translateY(-1px);
		transition-duration: var(--motion-duration-instant);
	}

	.card--selected {
		border-color: var(--color-accent);
		box-shadow: var(--elevation-2), var(--glow-accent), var(--sheen-strong);
	}

	.card--selected .card__bloom {
		opacity: 0.7;
	}
</style>
