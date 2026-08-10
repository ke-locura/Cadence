<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	/**
	 * Sizes start at 38px and go up; nothing here is small enough to be a
	 * mis-tap. Every variant shares one press transform so pressing any control
	 * in the product feels like pressing the same physical thing.
	 */

	type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
	type Size = 'sm' | 'md' | 'lg';

	interface Props extends HTMLButtonAttributes {
		variant?: Variant;
		size?: Size;
		element?: HTMLButtonElement;
		children: Snippet;
	}

	let {
		variant = 'primary',
		size = 'md',
		element = $bindable(),
		type = 'button',
		class: className,
		children,
		...rest
	}: Props = $props();
</script>

<button
	bind:this={element}
	{type}
	class={['btn', `btn--${variant}`, `btn--${size}`, className]}
	{...rest}
>
	<span class="btn__label">{@render children()}</span>
</button>

<style>
	/* Every control in the product is a pill. It is the single strongest carrier
	   of the visual language: a rounded rectangle reads as a form field, a pill
	   reads as an object you can pick up. */
	.btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--radius-full);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.012em;
		white-space: nowrap;
		isolation: isolate;
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-spring),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.btn__label {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.btn:hover:not(:disabled) {
		transform: translateY(-1px);
	}

	/* Past the resting position, not just back to it: that overshoot is what
	   registers as a click landing rather than a state change. */
	.btn:active:not(:disabled) {
		transform: translateY(1px) scale(0.985);
		transition-duration: var(--motion-duration-instant);
	}

	.btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	/* Pills need more horizontal room than a rectangle for the label to sit off
	   the curve, so every size gains padding rather than height. */
	.btn--sm {
		height: 38px;
		padding: 0 var(--space-5);
		font-size: var(--text-sm);
	}

	.btn--md {
		height: 46px;
		padding: 0 var(--space-6);
		font-size: var(--text-base);
	}

	.btn--lg {
		height: 56px;
		padding: 0 var(--space-10);
		font-size: var(--text-md);
	}

	/* The primary action carries the only saturated fill in the system, plus a
	   top sheen so it reads as lit rather than painted. #4b0082 sits only 1.5:1
	   from the dark ground, so the fill is graded from a lit top edge down to the
	   anchor and given a halo of its own light. Without those it would read as a
	   hole cut in the page rather than a raised control. */
	.btn--primary {
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		color: #fff;
		border-color: color-mix(in srgb, var(--color-indigo-soft) 42%, transparent);
		box-shadow: var(--elevation-2), var(--glow-action), var(--sheen-strong);
	}

	.btn--primary:hover:not(:disabled) {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 68%, transparent);
		box-shadow: var(--elevation-3), var(--glow-action-hover), var(--sheen-strong);
	}

	/* Translucent rather than filled, so a secondary action sits in the room's
	   light instead of covering it. */
	.btn--secondary {
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
		color: var(--color-text-primary);
		border-color: var(--color-border-default);
		box-shadow: var(--elevation-1), var(--sheen);
	}

	.btn--secondary:hover:not(:disabled) {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 42%, var(--color-border-strong));
		background: color-mix(in srgb, var(--color-indigo-core) 14%, var(--glass-surface));
		box-shadow: var(--elevation-2), var(--sheen);
	}

	.btn--ghost {
		background: transparent;
		color: var(--color-text-secondary);
	}

	.btn--ghost:hover:not(:disabled) {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.btn--danger {
		background: transparent;
		color: var(--color-danger);
		border-color: color-mix(in srgb, var(--color-danger) 38%, transparent);
	}

	.btn--danger:hover:not(:disabled) {
		background: color-mix(in srgb, var(--color-danger) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-danger) 62%, transparent);
	}

	@media (pointer: coarse) {
		.btn--sm {
			height: 44px;
		}
	}
</style>
