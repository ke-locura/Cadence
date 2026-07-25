<script lang="ts">
	import { resolve } from '$app/paths';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';

	interface Props {
		message?: string;
		homeHref?: '/';
	}

	let { message = 'Opening your screenplay', homeHref }: Props = $props();
</script>

<div class="loading" role="status" aria-live="polite">
	<CadenceLogo />
	<p class="loading__text">{message}</p>
	{#if homeHref}
		<a class="loading__home" href={resolve(homeHref)}>Back to projects</a>
	{/if}
</div>

<style>
	.loading {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-4);
		min-height: 60vh;
		padding: var(--space-8);
	}

	.loading__text {
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.loading__home {
		min-height: 36px;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		font-size: 0.75rem;
		font-weight: 600;
	}

	.loading__home:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}
</style>
