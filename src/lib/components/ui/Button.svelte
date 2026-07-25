<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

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
	{@render children()}
</button>

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		font-weight: 500;
		letter-spacing: -0.01em;
		white-space: nowrap;
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease,
			color 0.15s ease;
	}

	.btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.btn--sm {
		height: 32px;
		padding: 0 var(--space-3);
		font-size: 0.8125rem;
	}

	.btn--md {
		height: 38px;
		padding: 0 var(--space-4);
		font-size: 0.875rem;
	}

	.btn--lg {
		height: 44px;
		padding: 0 var(--space-6);
		font-size: 0.9375rem;
	}

	.btn--primary {
		background: var(--color-accent-action);
		color: #fff;
	}

	.btn--primary:hover:not(:disabled) {
		background: var(--color-accent-action-hover);
	}

	.btn--secondary {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		border-color: var(--color-border-default);
	}

	.btn--secondary:hover:not(:disabled) {
		background: var(--color-surface-3);
		border-color: var(--color-border-strong);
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
		border-color: var(--color-border-default);
	}

	.btn--danger:hover:not(:disabled) {
		background: color-mix(in srgb, var(--color-danger) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-danger) 55%, transparent);
	}

	@media (pointer: coarse) {
		.btn--sm,
		.btn--md {
			height: 44px;
		}
	}
</style>
