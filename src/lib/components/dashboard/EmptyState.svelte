<script lang="ts">
	import type { Snippet } from 'svelte';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';

	interface Props {
		title: string;
		copy: string;
		/** The one action that resolves the emptiness, when there is one. */
		action?: Snippet;
	}

	let { title, copy, action }: Props = $props();
</script>

<div class="empty">
	<Wordmark size="lg" decorative />
	<h3 class="empty__title">{title}</h3>
	<p class="empty__copy">{copy}</p>
	{#if action}
		<div class="empty__action">{@render action()}</div>
	{/if}
</div>

<style>
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: var(--space-3);
		padding: var(--space-16) var(--space-6);
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
	}

	.empty__title {
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.empty__copy {
		max-width: 34ch;
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.empty__action {
		margin-top: var(--space-2);
	}
</style>
