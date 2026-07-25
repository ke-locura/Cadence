<script lang="ts">
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
</script>

<div class="empty">
	<CadenceLogo />
	<h3 class="empty__title">No projects yet</h3>
	<p class="empty__copy">Create your first screenplay.</p>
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
</style>
