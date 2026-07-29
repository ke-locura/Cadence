<script lang="ts">
	import { untrack } from 'svelte';
	import Menu from '@lucide/svelte/icons/menu';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import Circle from '@lucide/svelte/icons/circle';
	import WorkspaceHomeButton from './WorkspaceHomeButton.svelte';
	import ThemeToggle from '$lib/components/ui/ThemeToggle.svelte';
	import type { EditorSession, SaveStatus } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
		onhome: () => void | Promise<void>;
		onopennav?: () => void;
	}

	let { session, workspace, onhome, onopennav }: Props = $props();
	let titleDraft = $state(untrack(() => session.project.title));
	let editingTitle = $state(false);

	const statusLabel: Record<SaveStatus, string> = {
		unsaved: 'Unsaved changes',
		saving: 'Saving',
		saved: 'Saved',
		error: 'Save failed'
	};

	$effect(() => {
		if (!editingTitle) titleDraft = session.project.title;
	});

	function onTitleInput(value: string): void {
		titleDraft = value;
		if (value.trim()) session.updateTitle(value);
	}

	function commitTitle(): void {
		editingTitle = false;
		titleDraft = titleDraft.trim() || 'Untitled';
		session.updateTitle(titleDraft);
	}

	function setWritingMode(mode: 'bound' | 'cards'): void {
		workspace.setWritingMode(mode);
		session.updateWritingMode(mode);
	}
</script>

<header class="wstop">
	<WorkspaceHomeButton onclick={onhome} compact />

	<button
		type="button"
		class="wstop__menu"
		aria-label="Open workspace navigation"
		onclick={() => (onopennav ? onopennav() : workspace.openNav())}
	>
		<Menu size={20} aria-hidden="true" />
	</button>

	<input
		class="wstop__title"
		aria-label="Project title"
		value={titleDraft}
		onfocus={() => (editingTitle = true)}
		oninput={(event) => onTitleInput(event.currentTarget.value)}
		onblur={commitTitle}
	/>

	<div class="wstop__views" role="group" aria-label="View">
		<button
			type="button"
			class:is-active={workspace.writingMode === 'bound'}
			aria-pressed={workspace.writingMode === 'bound'}
			onclick={() => setWritingMode('bound')}>Bound Script</button
		>
		<button
			type="button"
			class:is-active={workspace.writingMode === 'cards'}
			aria-pressed={workspace.writingMode === 'cards'}
			onclick={() => setWritingMode('cards')}>Scene Cards</button
		>
	</div>

	<div class="wstop__tools">
		{#if workspace.writingMode === 'bound'}
			<div class="wstop__status" data-status={session.saveStatus} aria-live="polite">
				{#if session.saveStatus === 'saved'}
					<Check size={15} aria-hidden="true" />
				{:else if session.saveStatus === 'saving'}
					<LoaderCircle size={15} class="spin" aria-hidden="true" />
				{:else if session.saveStatus === 'error'}
					<CircleAlert size={15} aria-hidden="true" />
				{:else}
					<Circle size={15} aria-hidden="true" />
				{/if}
				<span>{statusLabel[session.saveStatus]}</span>
				{#if session.saveStatus === 'error'}
					<button type="button" class="wstop__retry" onclick={() => session.saveNow()}>Retry</button
					>
				{/if}
			</div>
		{/if}
		<ThemeToggle />
	</div>
</header>

<style>
	.wstop {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 68px;
		padding: var(--space-3) clamp(var(--space-4), 3vw, var(--space-6));
		border-bottom: 1px solid var(--color-border-subtle);
		/* Translucent so the script scrolls under the chrome rather than being
		   cut off by an opaque band. */
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
	}

	.wstop__menu {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
	}

	@media (max-width: 420px) {
		.wstop {
			gap: var(--space-2);
			padding-inline: var(--space-2);
		}
	}

	.wstop__menu:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.wstop__title {
		flex: 1;
		min-width: 0;
		height: 42px;
		padding: 0 var(--space-3);
		font-size: 1.0625rem;
		font-weight: var(--weight-semibold);
		letter-spacing: -0.04em;
		color: var(--color-text-primary);
		background: transparent;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		transition:
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	/* The title is editable in place, so it has to look editable on approach
	   without looking like a form field at rest. */
	.wstop__title:hover {
		border-color: var(--color-border-default);
		background: var(--color-surface-2);
	}

	.wstop__title:focus-visible {
		border-color: var(--color-accent);
		background: var(--color-surface-2);
	}

	.wstop__status {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px var(--space-3);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.wstop__tools {
		display: inline-flex;
		align-items: center;
		gap: var(--space-3);
		flex: none;
	}

	.wstop__views {
		display: inline-flex;
		align-items: center;
		padding: 4px;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
	}

	.wstop__views button {
		height: 34px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
		color: var(--color-text-secondary);
		white-space: nowrap;
		transition:
			color var(--motion-duration-fast) var(--motion-ease-standard),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			transform var(--motion-duration-fast) var(--motion-ease-spring);
	}

	.wstop__views button:active {
		transform: scale(0.96);
	}

	.wstop__views button:hover,
	.wstop__views button:focus-visible {
		color: var(--color-text-primary);
		background: var(--color-surface-3);
	}

	.wstop__views button.is-active {
		color: #fff;
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		box-shadow: var(--elevation-1), var(--sheen-strong);
	}

	.wstop__status[data-status='saved'] {
		color: var(--color-success);
	}

	.wstop__status[data-status='error'] {
		color: var(--color-danger);
	}

	.wstop__retry {
		margin-left: var(--space-2);
		padding: 2px var(--space-2);
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-border-default);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.6875rem;
	}

	:global(.wstop__status .spin) {
		animation: wstop-spin 0.8s linear infinite;
	}

	@media (min-width: 1024px) {
		.wstop__menu {
			display: none;
		}
	}

	@media (max-width: 720px) {
		.wstop__views button {
			padding: 0 var(--space-2);
		}

		.wstop__status span {
			display: none;
		}
	}

	@keyframes wstop-spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
