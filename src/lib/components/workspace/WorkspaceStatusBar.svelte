<script lang="ts">
	import type { EditorSession, SaveStatus } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';
	import type { ElementType } from '$lib/screenplay';
	import { relativeTime } from '$lib/project/types';

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
	}

	let { session, workspace }: Props = $props();

	const ELEMENT_LABELS: Record<ElementType, string> = {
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

	const saveLabel: Record<SaveStatus, string> = {
		unsaved: 'Unsaved',
		saving: 'Saving',
		saved: 'Saved',
		error: 'Save failed'
	};

	const cursor = $derived(
		session.selection.selectionSize > 0
			? `${session.selection.selectionSize} selected`
			: `Block ${session.selection.blockIndex + 1} / ${session.selection.blockCount}`
	);

	const isSceneCards = $derived(workspace.writingMode === 'cards');
	const lastSaved = $derived(relativeTime(session.lastSavedAt));
</script>

<footer class="statusbar" aria-label="Screenplay status">
	<div class="statusbar__group">
		{#if isSceneCards}
			<span class="statusbar__stat statusbar__stat--primary">
				<strong>{session.statistics.completedScenes} / {session.statistics.scenes}</strong> scenes complete
			</span>
			<span class="statusbar__stat"><strong>{session.statistics.totalWords}</strong> words</span>
			<span class="statusbar__stat statusbar__stat--secondary"
				><strong>{session.statistics.pages}</strong> pages</span
			>
		{:else}
			<span class="statusbar__stat statusbar__stat--primary"
				><strong>{session.statistics.pages}</strong> pages</span
			>
			<span class="statusbar__stat"
				><strong>{session.statistics.estimatedRuntimeMinutes}</strong> min</span
			>
			<span class="statusbar__stat"><strong>{session.statistics.totalWords}</strong> words</span>
			<span class="statusbar__stat statusbar__stat--secondary">
				<strong>{session.statistics.completedScenes} / {session.statistics.scenes}</strong> scenes complete
			</span>
		{/if}
		<span class="statusbar__stat statusbar__stat--secondary"
			><strong>+{session.sessionTotals.pagesAddedToday}</strong> pages today</span
		>
		<span class="statusbar__stat statusbar__stat--secondary"
			><strong>+{session.sessionTotals.wordsAddedToday}</strong> words today</span
		>
	</div>

	<div class="statusbar__group statusbar__group--end">
		<time
			class="statusbar__stat statusbar__stat--saved-at"
			datetime={session.lastSavedAt ?? undefined}
			title={session.lastSavedAt ? new Date(session.lastSavedAt).toLocaleString() : undefined}
		>
			Last saved {lastSaved.toLowerCase()}
		</time>
		<span class="statusbar__pill" aria-live="polite"
			>{ELEMENT_LABELS[session.selection.elementType]}</span
		>
		<span class="statusbar__stat">{cursor}</span>
		<span class="statusbar__save" data-status={session.saveStatus}
			>{saveLabel[session.saveStatus]}</span
		>
	</div>
</footer>

<style>
	.statusbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		padding: 6px var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
		background: var(--color-surface-1);
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.statusbar__group {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}

	.statusbar__group--end {
		gap: var(--space-3);
	}

	.statusbar__stat strong {
		color: var(--color-text-secondary);
		font-weight: 600;
	}

	.statusbar__stat--primary strong {
		color: var(--color-text-primary);
	}

	.statusbar__stat--saved-at {
		white-space: nowrap;
	}

	.statusbar__pill {
		padding: 2px var(--space-2);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--color-accent) 14%, transparent);
		color: var(--color-accent-bright);
		font-weight: 500;
	}

	.statusbar__save[data-status='saved'] {
		color: var(--color-success);
	}

	.statusbar__save[data-status='error'] {
		color: var(--color-danger);
	}

	@media (max-width: 1180px) {
		.statusbar__stat--secondary {
			display: none;
		}
	}

	@media (max-width: 760px) {
		.statusbar__stat--saved-at,
		.statusbar__pill,
		.statusbar__group--end .statusbar__stat:not(.statusbar__stat--saved-at) {
			display: none;
		}
	}
</style>
