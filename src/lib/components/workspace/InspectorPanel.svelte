<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import OutlinePanel from './OutlinePanel.svelte';
	import SceneInspector from './SceneInspector.svelte';
	import CharacterInspector from './CharacterInspector.svelte';
	import LocationInspector from './LocationInspector.svelte';
	import NotesInspector from './NotesInspector.svelte';
	import HistoryPanel from './HistoryPanel.svelte';
	import StatisticsPanel from './StatisticsPanel.svelte';
	import RuntimePanel from './RuntimePanel.svelte';
	import ObjectInspector from '$lib/components/story/ObjectInspector.svelte';
	import PropsPanel from '$lib/components/story/PropsPanel.svelte';
	import BeatsPanel from '$lib/components/story/BeatsPanel.svelte';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import type { WorkspaceState, WorkspaceView } from '$lib/stores/workspace-store.svelte';
	import type { StoryRef } from '$lib/story/types';

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
		story: StoryState;
		onopenobject: (ref: StoryRef) => void;
	}

	let { session, workspace, story, onopenobject }: Props = $props();

	const TITLES: Record<Exclude<WorkspaceView, 'script'>, string> = {
		outline: 'Outline',
		characters: 'Characters',
		locations: 'Locations',
		notes: 'Notes & Comments',
		history: 'History',
		statistics: 'Statistics',
		runtime: 'Runtime',
		context: 'Object',
		props: 'Props',
		beats: 'Beats'
	};

	/** What the object panel shows: whatever the graph currently has selected. */
	const inspected = $derived<StoryRef | null>(
		story.selection ??
			(session.selection.sceneId ? { kind: 'scene', id: session.selection.sceneId } : null)
	);

	function goToScene(sceneId: string): void {
		const heading = story.graph.headingOf(sceneId);
		if (heading) session.scrollToScene(heading);
	}

	const title = $derived(
		workspace.activeView === 'script' ? 'Inspector' : TITLES[workspace.activeView]
	);
</script>

<section class="inspector" aria-label={title}>
	<header class="inspector__head">
		<h2 class="inspector__title">{title}</h2>
		<button
			type="button"
			class="inspector__close"
			aria-label="Close inspector"
			onclick={() => workspace.closeInspector()}
		>
			<X size={17} aria-hidden="true" />
		</button>
	</header>

	<div class="inspector__body">
		{#if workspace.activeView === 'outline'}
			<OutlinePanel {session} {workspace} />
			<div class="inspector__divider" aria-hidden="true"></div>
			<SceneInspector {session} />
		{:else if workspace.activeView === 'characters'}
			<CharacterInspector {session} />
		{:else if workspace.activeView === 'locations'}
			<LocationInspector {session} />
		{:else if workspace.activeView === 'notes'}
			<NotesInspector {session} />
		{:else if workspace.activeView === 'history'}
			<HistoryPanel {session} />
		{:else if workspace.activeView === 'statistics'}
			<StatisticsPanel {session} />
		{:else if workspace.activeView === 'runtime'}
			<RuntimePanel document={session.document} pageCount={session.statistics.pages} />
		{:else if workspace.activeView === 'context'}
			{#if inspected}
				<ObjectInspector
					graph={story.graph}
					target={inspected}
					onopen={onopenobject}
					ongoto={goToScene}
				/>
			{:else}
				<p class="inspector__empty">Put the cursor in a scene to inspect it.</p>
			{/if}
		{:else if workspace.activeView === 'props'}
			<PropsPanel {story} ongoto={goToScene} onopen={onopenobject} />
		{:else if workspace.activeView === 'beats'}
			<BeatsPanel {session} {story} ongoto={goToScene} onopen={onopenobject} />
		{:else}
			<OutlinePanel {session} {workspace} />
		{/if}
	</div>
</section>

<style>
	.inspector {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		background: var(--color-surface-1);
	}

	.inspector__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.inspector__title {
		font-size: 0.8125rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-secondary);
	}

	.inspector__close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
	}

	.inspector__close:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.inspector__body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}

	.inspector__divider {
		height: 1px;
		background: var(--color-border-subtle);
		margin: var(--space-2) var(--space-3);
	}

	.inspector__empty {
		padding: var(--space-4);
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}
</style>
