<script lang="ts">
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';

	interface Props {
		onclick: () => void | Promise<void>;
		label?: string;
		compact?: boolean;
	}

	let { onclick, label = 'Back to projects', compact = false }: Props = $props();
</script>

<button type="button" class:compact class="workspace-home" aria-label={label} {onclick}>
	<CadenceLogo size="compact" decorative />
	<span>Projects</span>
</button>

<style>
	.workspace-home {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text-secondary);
		font-size: 0.75rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.workspace-home :global(.cadence-logo) {
		width: 18px;
		height: 18px;
	}

	.workspace-home:hover {
		border-color: var(--color-border-default);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.workspace-home.compact {
		padding-inline: var(--space-2);
	}

	@media (pointer: coarse) {
		.workspace-home {
			min-height: 44px;
		}
	}

	@media (max-width: 560px) {
		.workspace-home span {
			display: none;
		}
	}
</style>
