<script lang="ts">
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { moveSceneByOffset } from '$lib/editor/scene-ordering';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';

	/**
	 * The scene board beside the screenplay.
	 *
	 * Every value on a card is derived from the canonical document by
	 * `deriveScenes`, so there is one source of truth and the outline cannot
	 * disagree with the pages. Editing a heading in the script changes the card,
	 * because the card was never storing anything.
	 *
	 * Reordering goes through `moveSceneByOffset`, which moves the scene in the
	 * canonical document and keeps its stable id. Scene numbers are a rendering of
	 * position, never the identity: two scenes swapping places swap numbers and
	 * keep their ids, which is what stops a reorder from orphaning the script.
	 */

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
	}

	let { session, workspace }: Props = $props();

	/**
	 * Which scene the writer is in.
	 *
	 * Cards mode tracks its own selection; bound mode follows the caret. Read
	 * once here rather than at three points in the markup.
	 */
	const currentSceneId = $derived(
		workspace.writingMode === 'cards' ? workspace.activeSceneId : session.activeSceneId
	);

	function openScene(sceneId: string, headingElementId: string): void {
		if (workspace.writingMode === 'cards') {
			workspace.setActiveScene(sceneId);
			workspace.captureCursor(null, 0, sceneId);
			return;
		}
		session.scrollToScene(headingElementId);
	}

	/**
	 * Move a scene without touching the mouse.
	 *
	 * Drag and drop is not the only way to reorder, and on this panel it is not a
	 * way at all yet: these controls are the reorder mechanism, which means the
	 * feature is keyboard-accessible by construction rather than by retrofit.
	 */
	function move(sceneId: string, offset: -1 | 1): void {
		const scene = session.scenes.find((candidate) => candidate.id === sceneId);
		if (!scene) return;
		moveSceneByOffset({ session, workspace }, scene, offset);
	}

	/** A one-line description a screen reader can read as a whole. */
	function sceneLabel(number: number, heading: string): string {
		return `Scene ${number}, ${heading}`;
	}
</script>

<div class="outline">
	{#if session.scenes.length === 0}
		<p class="outline__empty">No scenes yet. Add a scene heading to build your outline.</p>
	{:else}
		<ol class="outline__list">
			{#each session.scenes as scene, index (scene.id)}
				{@const active = currentSceneId === scene.id}
				<li class="outline__row" class:is-active={active}>
					<button
						type="button"
						class="outline__item"
						aria-current={active ? 'true' : undefined}
						aria-label={sceneLabel(scene.number, scene.heading)}
						onclick={() => openScene(scene.id, scene.headingElementId)}
					>
						<span class="outline__top">
							<span class="outline__num">{scene.number}</span>
							<span class="outline__heading">{scene.heading}</span>
							<span class="outline__page">p.{scene.page}</span>
						</span>

						{#if scene.summary}
							<span class="outline__summary">{scene.summary}</span>
						{/if}

						{#if scene.characters.length > 0}
							<span class="outline__cast">{scene.characters.slice(0, 4).join(' · ')}</span>
						{/if}
					</button>

					<span class="outline__move">
						<button
							type="button"
							class="outline__nudge"
							aria-label={`Move ${sceneLabel(scene.number, scene.heading)} earlier`}
							disabled={index === 0}
							onclick={() => move(scene.id, -1)}
						>
							<ChevronUp size={14} aria-hidden="true" />
						</button>
						<button
							type="button"
							class="outline__nudge"
							aria-label={`Move ${sceneLabel(scene.number, scene.heading)} later`}
							disabled={index === session.scenes.length - 1}
							onclick={() => move(scene.id, 1)}
						>
							<ChevronDown size={14} aria-hidden="true" />
						</button>
					</span>
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.outline {
		padding: var(--space-3);
	}

	.outline__empty {
		padding: var(--space-4);
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	.outline__list {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	/*
	 * The row holds the card and its reorder controls. The controls stay hidden
	 * until the row is hovered or something inside it has focus, so a long
	 * screenplay reads as a list of scenes rather than a list of buttons.
	 */
	.outline__row {
		position: relative;
		display: flex;
		align-items: stretch;
		border-radius: var(--radius-md);
		border: 1px solid transparent;
	}

	.outline__row:hover {
		background: var(--color-surface-2);
	}

	.outline__row.is-active {
		background: color-mix(in srgb, var(--color-accent) 12%, transparent);
		border-color: var(--color-accent-muted);
	}

	.outline__item {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: var(--space-2) var(--space-3);
		text-align: left;
		background: transparent;
		border: 0;
	}

	.outline__top {
		display: grid;
		grid-template-columns: 26px 1fr auto;
		align-items: baseline;
		gap: var(--space-2);
	}

	.outline__num {
		font-size: var(--text-2xs);
		font-weight: 600;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
	}

	/* The heading is the strongest text on the card, set the way a slugline is. */
	.outline__heading {
		overflow: hidden;
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--color-text-primary);
		text-overflow: ellipsis;
		white-space: nowrap;
		text-transform: uppercase;
		letter-spacing: -0.01em;
	}

	.outline__page {
		font-size: var(--text-2xs);
		color: var(--color-text-muted);
		font-family: var(--font-mono);
	}

	/* Two lines at most: this is a reminder of the scene, not the scene. */
	.outline__summary {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		padding-left: calc(26px + var(--space-2));
		font-size: var(--text-xs);
		line-height: 1.45;
		color: var(--color-text-secondary);
	}

	.outline__cast {
		overflow: hidden;
		padding-left: calc(26px + var(--space-2));
		font-size: var(--text-2xs);
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.outline__move {
		display: flex;
		flex-direction: column;
		justify-content: center;
		flex: none;
		opacity: 0;
		transition: opacity var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.outline__row:hover .outline__move,
	.outline__row:focus-within .outline__move {
		opacity: 1;
	}

	.outline__nudge {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 20px;
		border-radius: var(--radius-sm);
		color: var(--color-text-muted);
		background: transparent;
	}

	.outline__nudge:hover:not(:disabled) {
		color: var(--color-text-primary);
		background: var(--color-surface-3);
	}

	.outline__nudge:disabled {
		opacity: 0.3;
		cursor: not-allowed;
	}

	/* Keyboard users never hover, so focus alone must reveal the controls. */
	.outline__nudge:focus-visible {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.outline__move {
			transition: none;
		}
	}
</style>
