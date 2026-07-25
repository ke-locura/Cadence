<script lang="ts">
	import type { Snippet } from 'svelte';

	type Variant = 'neutral' | 'purple' | 'success' | 'warning' | 'danger';

	interface Props {
		variant?: Variant;
		/** Show a leading status dot. */
		dot?: boolean;
		children: Snippet;
	}

	let { variant = 'neutral', dot = false, children }: Props = $props();
</script>

<span class={['badge', `badge--${variant}`]}>
	{#if dot}
		<span class="badge__dot" aria-hidden="true"></span>
	{/if}
	{@render children()}
</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 22px;
		padding: 0 var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1;
		letter-spacing: -0.005em;
		white-space: nowrap;
	}

	.badge__dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}

	.badge--neutral {
		background: var(--color-surface-2);
		border-color: var(--color-border-subtle);
		color: var(--color-text-secondary);
	}

	.badge--purple {
		background: color-mix(in srgb, var(--color-accent) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-accent) 34%, transparent);
		color: var(--color-accent-bright);
	}

	.badge--success {
		background: color-mix(in srgb, var(--color-success) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-success) 32%, transparent);
		color: var(--color-success);
	}

	.badge--warning {
		background: color-mix(in srgb, var(--color-warning) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-warning) 32%, transparent);
		color: var(--color-warning);
	}

	.badge--danger {
		background: color-mix(in srgb, var(--color-danger) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-danger) 32%, transparent);
		color: var(--color-danger);
	}
</style>
