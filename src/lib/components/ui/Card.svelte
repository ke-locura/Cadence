<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	/**
	 * A card is a lit object, not a bordered div. Four things do that work: a
	 * top sheen, an elevation that grows on hover, a soft accent bloom that
	 * fades in behind the surface so the lift has a light source, and a thin
	 * band of light that travels the border while the card is held.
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
	<span class="card__ring" aria-hidden="true"></span>
	<div class="card__content">{@render children()}</div>
</div>

<style>
	/* An object in the room, not a bordered div: translucent so the ambient light
	   passes through it, generously rounded, and lifted on a soft indigo shadow
	   rather than pinned down by a hard outline. */
	.card {
		position: relative;
		isolation: isolate;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-2xl);
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
		box-shadow: var(--elevation-2), var(--sheen);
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

	/*
	 * The travelling border light. A conic sliver spins inside an element
	 * masked down to the 1px border band, so only the border ever shows it.
	 * Transform-only animation: the compositor carries it, typing never does.
	 */
	.card__ring {
		position: absolute;
		inset: -1px;
		z-index: 2;
		border-radius: inherit;
		padding: 1px;
		opacity: 0;
		pointer-events: none;
		overflow: hidden;
		mask:
			linear-gradient(#fff 0 0) content-box,
			linear-gradient(#fff 0 0);
		mask-composite: exclude;
		transition: opacity var(--motion-duration-panel) var(--motion-ease-standard);
	}

	.card__ring::before {
		content: '';
		position: absolute;
		inset: -120%;
		background: conic-gradient(
			from 0deg,
			transparent 0deg 200deg,
			color-mix(in srgb, var(--color-accent) 65%, transparent) 260deg,
			var(--color-accent-bright) 300deg,
			transparent 340deg 360deg
		);
		animation: cadence-orbit 4.8s linear infinite;
		animation-play-state: paused;
	}

	.card--interactive {
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.card--interactive:hover,
	.card--interactive:focus-within {
		transform: translateY(-6px);
		border-color: color-mix(in srgb, var(--color-indigo-soft) 44%, var(--color-border-default));
		box-shadow: var(--elevation-4), var(--glow-accent), var(--sheen-strong);
	}

	.card--interactive:hover .card__bloom,
	.card--interactive:focus-within .card__bloom {
		opacity: 1;
	}

	.card--interactive:hover .card__ring,
	.card--interactive:focus-within .card__ring {
		opacity: 1;
	}

	.card--interactive:hover .card__ring::before,
	.card--interactive:focus-within .card__ring::before {
		animation-play-state: running;
	}

	@media (prefers-reduced-motion: reduce) {
		/* The hover glow stays; only the orbit stops. */
		.card__ring::before {
			animation: none;
		}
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
