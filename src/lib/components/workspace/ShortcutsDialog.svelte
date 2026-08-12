<script lang="ts">
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { ELEMENT_SHORTCUTS, EDITOR_SHORTCUTS } from '$lib/screenplay';
	import { APP_SHORTCUTS } from '$lib/shortcuts/registry';

	/*
	 * Registry first, then the editing conventions that have no chord of their own
	 * (Enter, Tab, Escape behaviour). Listing the bound chords from the registry
	 * rather than retyping them is what stops this dialog from telling the writer
	 * about a shortcut that no longer exists.
	 */
	const bound = APP_SHORTCUTS.filter((entry) => entry.listed !== false);

	interface Props {
		onclose: () => void;
		onhome?: () => void | Promise<void>;
	}

	let { onclose, onhome }: Props = $props();
</script>

<Dialog
	title="Keyboard shortcuts"
	description="Write without leaving the keyboard."
	{onclose}
	{onhome}
>
	<div class="shortcuts">
		<section>
			<h3 class="shortcuts__heading">Element types</h3>
			<ul class="shortcuts__list">
				{#each ELEMENT_SHORTCUTS as shortcut (shortcut.elementType)}
					<li class="shortcuts__row">
						<span>{shortcut.label}</span>
						<kbd>{shortcut.display}</kbd>
					</li>
				{/each}
			</ul>
		</section>
		<section>
			<h3 class="shortcuts__heading">Commands</h3>
			<ul class="shortcuts__list">
				{#each bound as entry (entry.id)}
					<li class="shortcuts__row">
						<span>{entry.label}</span>
						<kbd>{entry.display}</kbd>
					</li>
				{/each}
			</ul>
		</section>
		<section>
			<h3 class="shortcuts__heading">Editing</h3>
			<ul class="shortcuts__list">
				{#each EDITOR_SHORTCUTS as shortcut (shortcut.label)}
					<li class="shortcuts__row">
						<span>{shortcut.label}</span>
						<kbd>{shortcut.display}</kbd>
					</li>
				{/each}
			</ul>
		</section>
	</div>
</Dialog>

<style>
	.shortcuts {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-6);
	}

	@media (min-width: 480px) {
		.shortcuts {
			grid-template-columns: 1fr 1fr;
		}
	}

	.shortcuts__heading {
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
		margin-bottom: var(--space-3);
	}

	.shortcuts__list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.shortcuts__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
	}

	kbd {
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		padding: 3px 7px;
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		color: var(--color-text-primary);
		white-space: nowrap;
	}
</style>
