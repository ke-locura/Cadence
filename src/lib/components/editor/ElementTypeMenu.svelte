<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Check from '@lucide/svelte/icons/check';
	import { ELEMENT_SHORTCUTS, type ElementType } from '$lib/screenplay';

	interface Props {
		current: ElementType;
		onselect: (type: ElementType) => void;
	}

	let { current, onselect }: Props = $props();

	interface Entry {
		type: ElementType;
		label: string;
		display: string | null;
	}

	const entries: Entry[] = [
		...ELEMENT_SHORTCUTS.map((shortcut) => ({
			type: shortcut.elementType,
			label: shortcut.label,
			display: shortcut.display
		})),
		{ type: 'act_break', label: 'Act Break', display: null },
		{ type: 'page_break', label: 'Page Break', display: null }
	];

	const LABELS: Record<ElementType, string> = {
		scene_heading: 'Location',
		action: 'Action',
		character: 'Character',
		dialogue: 'Dialogue',
		parenthetical: 'Parenthetical',
		transition: 'Transition',
		shot: 'Shot',
		centered: 'Centered',
		lyrics: 'Lyrics',
		section: 'Section',
		note: 'Note',
		act_break: 'Act Break',
		page_break: 'Page Break',
		title_page_field: 'Title Field'
	};

	let open = $state(false);
	let triggerEl = $state<HTMLButtonElement>();
	let menuEl = $state<HTMLDivElement>();

	function toggle(): void {
		open = !open;
	}

	function close(returnFocus = true): void {
		open = false;
		if (returnFocus) triggerEl?.focus();
	}

	function choose(type: ElementType): void {
		onselect(type);
		close(false);
	}

	function onMenuKeydown(event: KeyboardEvent): void {
		const items = Array.from(
			menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []
		);
		const index = items.indexOf(document.activeElement as HTMLButtonElement);
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			items[(index + 1) % items.length]?.focus();
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			items[(index - 1 + items.length) % items.length]?.focus();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			close();
		} else if (event.key === 'Tab') {
			close(false);
		}
	}

	$effect(() => {
		if (!open) return;
		const onDocClick = (event: MouseEvent) => {
			if (!menuEl?.contains(event.target as Node) && !triggerEl?.contains(event.target as Node)) {
				open = false;
			}
		};
		document.addEventListener('mousedown', onDocClick);
		queueMicrotask(() =>
			menuEl?.querySelector<HTMLButtonElement>('[role="menuitemradio"]')?.focus()
		);
		return () => document.removeEventListener('mousedown', onDocClick);
	});
</script>

<div class="element-menu">
	<button
		bind:this={triggerEl}
		type="button"
		class="element-menu__trigger"
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={toggle}
	>
		<span>{LABELS[current]}</span>
		<ChevronDown size={15} aria-hidden="true" />
	</button>

	{#if open}
		<div
			bind:this={menuEl}
			class="element-menu__popup"
			role="menu"
			aria-label="Element type"
			tabindex="-1"
			onkeydown={onMenuKeydown}
		>
			{#each entries as entry (entry.type)}
				<button
					type="button"
					role="menuitemradio"
					aria-checked={entry.type === current}
					class="element-menu__item"
					onclick={() => choose(entry.type)}
				>
					<span class="element-menu__check" aria-hidden="true">
						{#if entry.type === current}<Check size={14} />{/if}
					</span>
					<span class="element-menu__label">{entry.label}</span>
					{#if entry.display}<span class="element-menu__kbd">{entry.display}</span>{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.element-menu {
		position: relative;
	}

	.element-menu__trigger {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		height: 34px;
		min-width: 150px;
		padding: 0 var(--space-3);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-primary);
		justify-content: space-between;
	}

	.element-menu__trigger:hover {
		border-color: var(--color-border-strong);
	}

	.element-menu__popup {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 40;
		min-width: 240px;
		padding: var(--space-1);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-panel);
	}

	.element-menu__item {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: 7px var(--space-2);
		border-radius: var(--radius-sm);
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
		text-align: left;
	}

	.element-menu__item:hover,
	.element-menu__item:focus-visible {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.element-menu__check {
		display: inline-flex;
		width: 16px;
		color: var(--color-accent-bright);
	}

	.element-menu__label {
		flex: 1;
	}

	.element-menu__kbd {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
	}
</style>
