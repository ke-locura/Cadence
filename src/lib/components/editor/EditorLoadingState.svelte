<script lang="ts">
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import { projectsRoute } from '$lib/navigation/routes';

	interface Props {
		message?: string;
		/** Offer the way out. Omitted where the surrounding shell already provides one. */
		showBack?: boolean;
	}

	let { message = 'Opening your screenplay', showBack = false }: Props = $props();
</script>

<div class="loading" role="status" aria-live="polite">
	<Wordmark size="lg" decorative />
	<p class="loading__text">{message}</p>
	{#if showBack}
		<a class="loading__home" href={projectsRoute()}>Back to Projects</a>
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
