<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	type Variant = 'default' | 'interactive' | 'selected';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		variant?: Variant;
		children: Snippet;
	}

	let { variant = 'default', class: className, children, ...rest }: Props = $props();
</script>

<div class={['card', `card--${variant}`, className]} {...rest}>
	{@render children()}
</div>

<style>
	.card {
		position: relative;
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		box-shadow: 0 1px 0 rgb(255 255 255 / 2%);
	}

	.card--interactive {
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			background-color var(--motion-duration-standard) var(--motion-ease-standard),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.card--interactive:hover {
		background: var(--color-surface-2);
		border-color: var(--color-border-default);
		box-shadow: var(--shadow-card);
		transform: translateY(-3px);
	}

	.card--interactive:focus-within {
		border-color: var(--color-accent-muted);
	}

	.card--selected {
		border-color: var(--color-accent);
		box-shadow: var(--shadow-focus);
	}
</style>
