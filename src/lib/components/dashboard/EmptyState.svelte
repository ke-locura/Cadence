<script lang="ts">
	import type { Snippet } from 'svelte';
	import WritingPageIllustration from '$lib/components/motion/WritingPageIllustration.svelte';

	interface Props {
		title: string;
		copy: string;
		/** The one action that resolves the emptiness, when there is one. */
		action?: Snippet;
	}

	let { title, copy, action }: Props = $props();
</script>

<div class="empty motion-rise">
	<WritingPageIllustration size="lg" />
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
		padding: var(--space-12) var(--space-6) var(--space-16);
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-2xl);
		box-shadow: var(--elevation-1), var(--sheen);
	}

	.empty__title {
		margin-top: var(--space-2);
		font-size: var(--text-xl);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.035em;
	}

	.empty__copy {
		max-width: 38ch;
		font-size: var(--text-base);
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.empty__action {
		margin-top: var(--space-3);
	}
</style>
