<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		/** Accessible name for the icon-only control. */
		label: string;
		size?: 'sm' | 'md';
		children: Snippet;
	}

	let {
		label,
		size = 'md',
		type = 'button',
		class: className,
		children,
		...rest
	}: Props = $props();
</script>

<button
	{type}
	class={['icon-btn', `icon-btn--${size}`, className]}
	aria-label={label}
	title={label}
	{...rest}
>
	{@render children()}
</button>

<style>
	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--color-text-secondary);
		background: transparent;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease,
			color 0.15s ease;
	}

	.icon-btn:hover:not(:disabled) {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.icon-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.icon-btn--sm {
		width: 28px;
		height: 28px;
	}

	.icon-btn--md {
		width: 34px;
		height: 34px;
	}

	@media (pointer: coarse) {
		.icon-btn--sm,
		.icon-btn--md {
			width: 44px;
			height: 44px;
		}
	}
</style>
