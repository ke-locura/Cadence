<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from '@lucide/svelte';
	import WorkspaceHomeButton from '$lib/components/workspace/WorkspaceHomeButton.svelte';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';

	interface Props {
		title: string;
		description?: string;
		onclose: () => void;
		onhome?: () => void | Promise<void>;
		dismissible?: boolean;
		size?: 'default' | 'wide';
		children: Snippet;
		footer?: Snippet;
	}

	let {
		title,
		description,
		onclose,
		onhome,
		dismissible = true,
		size = 'default',
		children,
		footer
	}: Props = $props();

	const uid = $props.id();
	const titleId = `dialog-${uid}`;
	const descriptionId = `dialog-description-${uid}`;
	let panel = $state<HTMLDivElement>();
	let previouslyFocused: HTMLElement | null = null;

	function focusableElements(): HTMLElement[] {
		if (!panel) return [];
		return Array.from(
			panel.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
			)
		);
	}

	function onKeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape' && dismissible) {
			event.preventDefault();
			onclose();
			return;
		}
		if (event.key !== 'Tab') return;
		const focusable = focusableElements();
		if (focusable.length === 0) return;
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}

	$effect(() => {
		previouslyFocused = document.activeElement as HTMLElement | null;
		const focusable = focusableElements();
		(
			panel?.querySelector<HTMLElement>('[data-dialog-initial-focus]') ??
			focusable[0] ??
			panel
		)?.focus();
		return () => previouslyFocused?.focus();
	});
</script>

<svelte:window onkeydown={onKeydown} />

<div class="dialog">
	<button
		type="button"
		class="dialog__backdrop"
		aria-label="Close dialog"
		disabled={!dismissible}
		onclick={onclose}
	></button>
	<div
		bind:this={panel}
		class="dialog__panel"
		class:dialog__panel--wide={size === 'wide'}
		role="dialog"
		aria-modal="true"
		aria-labelledby={titleId}
		aria-describedby={description ? descriptionId : undefined}
		tabindex="-1"
	>
		<header class="dialog__head">
			<div class="dialog__heading">
				<div class="dialog__title-row">
					{#if !onhome}
						<CadenceLogo size="compact" decorative />
					{/if}
					<h2 id={titleId} class="dialog__title">{title}</h2>
				</div>
				{#if description}<p id={descriptionId} class="dialog__desc">{description}</p>{/if}
			</div>
			<div class="dialog__head-actions">
				{#if onhome}
					<WorkspaceHomeButton onclick={onhome} compact />
				{/if}
				<button
					type="button"
					class="dialog__close"
					aria-label="Close dialog"
					disabled={!dismissible}
					onclick={onclose}
				>
					<X size={18} aria-hidden="true" />
				</button>
			</div>
		</header>

		<div class="dialog__body">
			{@render children()}
		</div>

		{#if footer}
			<footer class="dialog__footer">
				{@render footer()}
			</footer>
		{/if}
	</div>
</div>

<style>
	.dialog {
		position: fixed;
		inset: 0;
		z-index: 70;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--space-4);
	}

	.dialog__backdrop {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / 60%);
		border: 0;
		animation: dialog-backdrop-in var(--motion-duration-standard) var(--motion-ease-enter);
	}

	.dialog__panel {
		position: relative;
		width: min(520px, 100%);
		max-height: calc(100vh - var(--space-8));
		overflow-y: auto;
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-panel);
		padding: var(--space-6);
		animation: dialog-panel-in var(--motion-duration-panel) var(--motion-ease-enter);
	}

	.dialog__panel--wide {
		width: min(920px, 100%);
	}

	@keyframes dialog-backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes dialog-panel-in {
		from {
			opacity: 0;
			transform: translateY(var(--motion-distance-sm)) scale(0.99);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	.dialog__head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}

	.dialog__heading {
		min-width: 0;
	}

	.dialog__title-row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.dialog__head-actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
	}

	.dialog__title {
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.dialog__desc {
		margin-top: 4px;
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
	}

	.dialog__close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
	}

	.dialog__close:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.dialog__footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-6);
	}
</style>
