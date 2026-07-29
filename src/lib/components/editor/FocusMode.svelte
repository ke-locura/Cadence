<script lang="ts">
	import Minimize2 from '@lucide/svelte/icons/minimize-2';
	import WorkspaceHomeButton from '$lib/components/workspace/WorkspaceHomeButton.svelte';
	import type { SaveStatus } from '$lib/stores/editor-store.svelte';

	interface Props {
		onexit: () => void;
		onhome: () => void | Promise<void>;
		saveStatus: SaveStatus;
	}

	let { onexit, onhome, saveStatus }: Props = $props();

	const statusLabel: Record<SaveStatus, string> = {
		unsaved: 'Unsaved',
		saving: 'Saving',
		saved: 'Saved',
		error: 'Save failed'
	};
</script>

<div class="focus-controls">
	<WorkspaceHomeButton onclick={onhome} compact />
	<span class="focus-status" data-status={saveStatus} aria-live="polite">
		{statusLabel[saveStatus]}
	</span>
	<button type="button" class="focus-exit" onclick={onexit}>
		<Minimize2 size={16} aria-hidden="true" />
		<span>Exit focus</span>
	</button>
</div>

<style>
	/* The controls arrive after the chrome has gone, so entering focus reads as
	   the room emptying and one quiet control remaining, not as a swap. */
	.focus-controls {
		position: fixed;
		top: var(--space-4);
		right: var(--space-4);
		z-index: 55;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		animation: focus-controls-enter var(--motion-duration-panel) var(--motion-ease-enter) backwards;
		animation-delay: var(--motion-duration-fast);
		transition: opacity var(--motion-duration-standard) var(--motion-ease-standard);
	}

	@keyframes focus-controls-enter {
		from {
			opacity: 0;
			transform: translateY(calc(-1 * var(--motion-distance-sm)));
		}
	}

	/* Until the writer reaches for them, the controls recede. */
	.focus-controls:not(:hover):not(:focus-within) {
		opacity: 0.55;
	}

	.focus-status {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.focus-status[data-status='saved'] {
		color: var(--color-success);
	}

	.focus-status[data-status='error'] {
		color: var(--color-danger);
	}

	.focus-exit {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		height: 36px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border-default);
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
		font-size: 0.8125rem;
		box-shadow: var(--shadow-panel);
	}

	.focus-exit:hover {
		color: var(--color-text-primary);
		border-color: var(--color-border-strong);
	}

	@media (pointer: coarse) {
		.focus-exit {
			height: 44px;
		}
	}

	@media (max-width: 560px) {
		.focus-controls {
			top: var(--space-2);
			right: var(--space-2);
			left: var(--space-2);
			justify-content: flex-end;
		}
	}
</style>
