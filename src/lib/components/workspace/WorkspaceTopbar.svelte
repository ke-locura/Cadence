<script lang="ts">
	import { untrack } from 'svelte';
	import { Menu, Check, Loader2, CircleAlert, Circle } from '@lucide/svelte';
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
					<Loader2 size={15} class="spin" aria-hidden="true" />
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
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 60px;
		padding: var(--space-2) clamp(var(--space-3), 3vw, var(--space-6));
		border-bottom: 1px solid var(--color-border-subtle);
		background: color-mix(in srgb, var(--color-surface-1) 94%, var(--color-background));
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
		height: 36px;
		padding: 0 var(--space-2);
		font-size: 1rem;
		font-weight: 620;
		letter-spacing: -0.035em;
		color: var(--color-text-primary);
		background: transparent;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
	}

	.wstop__title:hover {
		border-color: var(--color-border-subtle);
	}

	.wstop__title:focus-visible {
		border-color: var(--color-accent);
		background: var(--color-surface-2);
	}

	.wstop__status {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 0.75rem;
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
		padding: 2px;
		border: 1px solid var(--color-border-subtle);
		border-radius: 999px;
		background: var(--color-surface-2);
	}

	.wstop__views button {
		height: 28px;
		padding: 0 var(--space-3);
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--color-text-secondary);
		white-space: nowrap;
	}

	.wstop__views button:hover,
	.wstop__views button:focus-visible {
		color: var(--color-text-primary);
		background: var(--color-surface-3);
	}

	.wstop__views button.is-active {
		color: #fff;
		background: var(--color-accent-action);
		box-shadow: 0 3px 12px color-mix(in srgb, var(--color-accent) 22%, transparent);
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
