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
	.btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		font-weight: var(--weight-medium);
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

	.btn--sm {
		height: 38px;
		padding: 0 var(--space-4);
		font-size: var(--text-sm);
		border-radius: var(--radius-sm);
	}

	.btn--md {
		height: 44px;
		padding: 0 var(--space-5);
		font-size: var(--text-base);
	}

	.btn--lg {
		height: 52px;
		padding: 0 var(--space-8);
		font-size: var(--text-md);
		border-radius: var(--radius-lg);
	}

	/* The primary action carries the only saturated fill in the system, plus a
	   top sheen so it reads as lit rather than painted. */
	.btn--primary {
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		color: #fff;
		box-shadow: var(--elevation-2), var(--sheen-strong);
	}

	.btn--primary:hover:not(:disabled) {
		box-shadow: var(--elevation-3), var(--glow-accent), var(--sheen-strong);
	}

	.btn--secondary {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		border-color: var(--color-border-default);
		box-shadow: var(--elevation-1), var(--sheen);
	}

	.btn--secondary:hover:not(:disabled) {
		background: var(--color-surface-3);
		border-color: var(--color-border-strong);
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
