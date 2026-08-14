<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import Network from '@lucide/svelte/icons/network';
	import Waypoints from '@lucide/svelte/icons/waypoints';
	import Activity from '@lucide/svelte/icons/activity';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import Spline from '@lucide/svelte/icons/spline';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import Search from '@lucide/svelte/icons/search';
	import Stethoscope from '@lucide/svelte/icons/stethoscope';
	import StoryGraphView from './StoryGraphView.svelte';
	import DependencyExplorer from './DependencyExplorer.svelte';
	import PacingView from './PacingView.svelte';
	import TimelineView from './TimelineView.svelte';
	import ThreadsView from './ThreadsView.svelte';
	import BranchesView from './BranchesView.svelte';
	import QueryView from './QueryView.svelte';
	import HealthView from './HealthView.svelte';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';
	import { STORY_DECK_TITLES, type StoryDeckView } from '$lib/workspace/schema';
	import type { StoryRef } from '$lib/story/types';

	/**
	 * The story deck.
	 *
	 * Eight wide surfaces that need the room the rail cannot give them. It covers
	 * the screenplay rather than replacing it: the editor stays mounted
	 * underneath, so the caret, the scroll position and the undo stack are all
	 * exactly where they were when the writer comes back.
	 *
	 * Closing is always one key away, and navigating to a scene from any surface
	 * closes the deck and takes the writer to the page. This is a place to look
	 * at the story from, not a place to get stuck in.
	 */

	interface Props {
		view: StoryDeckView;
		session: EditorSession;
		story: StoryState;
		workspace: WorkspaceState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
		onfindreferences: (ref: StoryRef) => void;
		onswitchbranch: (branchId: string | null) => void | Promise<void>;
		dependencySource: StoryRef | null;
	}

	let {
		view,
		session,
		story,
		workspace,
		ongoto,
		onopen,
		onfindreferences,
		onswitchbranch,
		dependencySource
	}: Props = $props();

	const TABS: Array<{ view: StoryDeckView; icon: typeof Network }> = [
		{ view: 'graph', icon: Network },
		{ view: 'dependencies', icon: Waypoints },
		{ view: 'pacing', icon: Activity },
		{ view: 'timeline', icon: CalendarRange },
		{ view: 'threads', icon: Spline },
		{ view: 'branches', icon: GitBranch },
		{ view: 'query', icon: Search },
		{ view: 'health', icon: Stethoscope }
	];

	/** Navigating to a scene means going back to the page. */
	function goToScene(sceneId: string): void {
		ongoto(sceneId);
		workspace.closeDeck();
	}

	/**
	 * Move the screenplay behind the deck and stay put.
	 *
	 * The pacing timeline needs this: scrubbing is one continuous gesture, and a
	 * surface that closed itself on the first pointer move would make the whole
	 * feature unusable.
	 */
	function scrubToScene(sceneId: string): void {
		ongoto(sceneId);
	}

	const dependencyCount = $derived(
		story.graph.dependencies.filter((entry) => entry.status === 'active').length
	);
	const healthCount = $derived(story.health.total);

	function badgeFor(deckView: StoryDeckView): number | null {
		if (deckView === 'dependencies') return dependencyCount || null;
		if (deckView === 'health') return healthCount || null;
		if (deckView === 'branches') return story.branches.length || null;
		return null;
	}
</script>

<section class="deck" aria-label={STORY_DECK_TITLES[view]}>
	<header class="deck__bar">
		<nav class="deck__tabs" aria-label="Story surfaces">
			{#each TABS as tab (tab.view)}
				{@const badge = badgeFor(tab.view)}
				<button
					type="button"
					class="tab"
					class:is-active={view === tab.view}
					aria-current={view === tab.view ? 'page' : undefined}
					onclick={() => workspace.openDeck(tab.view)}
				>
					<tab.icon size={14} aria-hidden="true" />
					<span>{STORY_DECK_TITLES[tab.view]}</span>
					{#if badge !== null}<span class="tab__badge">{badge}</span>{/if}
				</button>
			{/each}
		</nav>
		<button
			type="button"
			class="deck__close"
			onclick={() => workspace.closeDeck()}
			aria-label="Back to the script"
		>
			<X size={16} aria-hidden="true" />
			<span>Back to the script</span>
		</button>
	</header>

	<div class="deck__body">
		{#if story.error}
			<p class="deck__error" role="alert">{story.error}</p>
		{/if}

		{#if view === 'graph'}
			<StoryGraphView {story} ongoto={goToScene} {onfindreferences} />
		{:else if view === 'dependencies'}
			<DependencyExplorer {story} ongoto={goToScene} {onopen} initialSource={dependencySource} />
		{:else if view === 'pacing'}
			<PacingView {story} document={session.document} ongoto={goToScene} onscrub={scrubToScene} />
		{:else if view === 'timeline'}
			<TimelineView {story} ongoto={goToScene} {onopen} />
		{:else if view === 'threads'}
			<ThreadsView {story} ongoto={goToScene} {onopen} />
		{:else if view === 'branches'}
			<BranchesView {story} {session} onswitch={onswitchbranch} ongoto={goToScene} />
		{:else if view === 'query'}
			<QueryView {story} ongoto={goToScene} {onopen} />
		{:else if view === 'health'}
			<HealthView {story} ongoto={goToScene} {onopen} />
		{/if}
	</div>
</section>

<style>
	.deck {
		position: absolute;
		inset: 0;
		z-index: 20;
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: var(--color-background);
		animation: cadence-deck-enter var(--motion-duration-panel) var(--motion-ease-enter);
	}

	@keyframes cadence-deck-enter {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.deck__bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		padding: var(--space-2) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
		background: var(--color-surface-1);
	}

	.deck__tabs {
		display: flex;
		gap: var(--space-1);
		overflow-x: auto;
		scrollbar-width: thin;
	}

	.tab {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-full);
		background: transparent;
		font-size: 0.75rem;
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.tab:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.tab.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 26%, transparent);
		color: var(--color-accent-bright);
	}

	:global([data-theme='light']) .tab.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 10%, transparent);
		color: var(--color-accent);
	}

	.tab__badge {
		padding: 0 5px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		font-size: 0.5625rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
	}

	.deck__close {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.deck__close:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.deck__body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}

	.deck__error {
		margin: var(--space-4);
		padding: var(--space-2) var(--space-3);
		border: 1px solid color-mix(in srgb, var(--color-danger) 40%, transparent);
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
		color: var(--color-danger);
	}
</style>
