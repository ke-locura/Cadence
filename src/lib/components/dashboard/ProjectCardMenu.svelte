<script lang="ts">
	import { MoreHorizontal } from '@lucide/svelte';
	import type { ProjectCardAction } from './card-actions';

	interface Props {
		/** Named in the trigger's accessible label so a screen reader knows which card it belongs to. */
		projectTitle: string;
		actions: ProjectCardAction[];
	}

	let { projectTitle, actions }: Props = $props();

	let open = $state(false);
	let trigger = $state<HTMLButtonElement>();
	let menu = $state<HTMLDivElement>();

	function items(): HTMLElement[] {
		return Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
	}

	function openMenu(focus: 'first' | 'last' = 'first'): void {
		open = true;
		queueMicrotask(() => {
			const entries = items();
			(focus === 'first' ? entries[0] : entries.at(-1))?.focus();
		});
	}

	function closeMenu(returnFocus = true): void {
		if (!open) return;
		open = false;
		if (returnFocus) queueMicrotask(() => trigger?.focus());
	}

	function run(action: ProjectCardAction): void {
		closeMenu();
		action.run();
	}

	function onTriggerKeydown(event: KeyboardEvent): void {
		if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			openMenu('first');
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			openMenu('last');
		}
	}

	function onMenuKeydown(event: KeyboardEvent): void {
		const entries = items();
		if (entries.length === 0) return;
		const index = entries.indexOf(document.activeElement as HTMLElement);
		if (event.key === 'Escape') {
			event.preventDefault();
			closeMenu();
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			entries[(index + 1) % entries.length]?.focus();
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			entries[(index - 1 + entries.length) % entries.length]?.focus();
		} else if (event.key === 'Home') {
			event.preventDefault();
			entries[0]?.focus();
		} else if (event.key === 'End') {
			event.preventDefault();
			entries.at(-1)?.focus();
		} else if (event.key === 'Tab') {
			// Tabbing away is a dismissal, not a trap: the card behind stays reachable.
			closeMenu(false);
		}
	}

	function onFocusOut(event: FocusEvent): void {
		const next = event.relatedTarget;
		if (next instanceof Node && menu?.contains(next)) return;
		if (next === trigger) return;
		closeMenu(false);
	}
</script>

{#if actions.length > 0}
	<div class="pmenu">
		<button
			bind:this={trigger}
			type="button"
			class="pmenu__trigger"
			aria-haspopup="menu"
			aria-expanded={open}
			aria-label={`Actions for ${projectTitle}`}
			onclick={() => (open ? closeMenu() : openMenu())}
			onkeydown={onTriggerKeydown}
		>
			<MoreHorizontal size={16} aria-hidden="true" />
		</button>

		{#if open}
			<!-- Dismisses a pointer click anywhere else without stealing keyboard focus. -->
			<button
				type="button"
				class="pmenu__scrim"
				tabindex="-1"
				aria-hidden="true"
				onclick={() => closeMenu(false)}
			></button>
			<div
				bind:this={menu}
				class="pmenu__list"
				role="menu"
				tabindex="-1"
				aria-label={`Actions for ${projectTitle}`}
				onkeydown={onMenuKeydown}
				onfocusout={onFocusOut}
			>
				{#each actions as action (action.id)}
					<button
						type="button"
						role="menuitem"
						class="pmenu__item"
						class:is-destructive={action.destructive}
						onclick={() => run(action)}
					>
						{action.label}
					</button>
				{/each}
			</div>
		{/if}
	</div>
{/if}

<style>
	.pmenu {
		position: relative;
		/* Above the card's full-surface open link, which is otherwise on top. */
		z-index: 2;
	}

	.pmenu__trigger {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-sm);
		color: var(--color-text-muted);
		background: transparent;
	}

	.pmenu__trigger:hover,
	.pmenu__trigger[aria-expanded='true'] {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.pmenu__scrim {
		position: fixed;
		inset: 0;
		z-index: 1;
		background: transparent;
		border: 0;
		cursor: default;
	}

	.pmenu__list {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 2;
		min-width: 190px;
		padding: var(--space-1, 4px);
		display: flex;
		flex-direction: column;
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-3);
		box-shadow: var(--shadow-panel);
	}

	.pmenu__item {
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-sm);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
		text-align: left;
		background: transparent;
		white-space: nowrap;
	}

	.pmenu__item:hover,
	.pmenu__item:focus-visible {
		background: var(--color-surface-2);
	}

	.pmenu__item.is-destructive {
		color: var(--color-danger);
	}
</style>
