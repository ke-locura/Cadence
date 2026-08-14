<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import ObjectInspector from './ObjectInspector.svelte';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import type { StoryRef } from '$lib/story/types';
	import { sameRef, STORY_ENTITY_LABELS } from '$lib/story/types';
	import { isCharacterCue, isDialogue, sortElementsByPosition } from '$lib/screenplay';

	/**
	 * The contextual sidecar.
	 *
	 * What the screenplay knows about wherever the cursor happens to be. It is
	 * not a dashboard and not a data dump: it follows the caret, shows the object
	 * under it, and shows nothing when there is nothing to show.
	 *
	 * Two behaviours make it feel like context rather than a panel. Moving the
	 * caret into a character cue - or into the dialogue beneath one - switches the
	 * sidecar to that character, because that is what the writer is thinking
	 * about at that moment. And anything the writer opens from inside it *pins*,
	 * so following a link to another character does not get yanked back the
	 * instant the caret moves.
	 */

	interface Props {
		session: EditorSession;
		story: StoryState;
		onclose: () => void;
		ongoto: (sceneId: string) => void;
		onfindreferences: (ref: StoryRef) => void;
		oncreatedependency: (ref: StoryRef) => void;
		onrename: (ref: StoryRef) => void;
	}

	let { session, story, onclose, ongoto, onfindreferences, oncreatedependency, onrename }: Props =
		$props();

	/**
	 * The object the caret is on.
	 *
	 * A character cue resolves to that character. So does dialogue and a
	 * parenthetical, by walking back to the cue that owns them - the writer
	 * typing a speech is working on the speaker, not on a nameless line.
	 * Everything else resolves to the scene.
	 */
	const cursorRef = $derived.by((): StoryRef | null => {
		const elementId = session.selection.elementId;
		const sceneId = session.selection.sceneId;
		if (!elementId) return sceneId ? { kind: 'scene', id: sceneId } : null;

		const ordered = sortElementsByPosition(story.document.elements);
		const index = ordered.findIndex((element) => element.id === elementId);
		if (index >= 0) {
			const element = ordered[index];
			if (isCharacterCue(element)) {
				const name = element.metadata.name.trim().toUpperCase();
				if (name) return { kind: 'character', id: name };
			}
			if (isDialogue(element) || element.type === 'parenthetical') {
				for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
					const previous = ordered[cursor];
					if (isCharacterCue(previous)) {
						const name = previous.metadata.name.trim().toUpperCase();
						if (name) return { kind: 'character', id: name };
						break;
					}
					if (previous.type !== 'dialogue' && previous.type !== 'parenthetical') break;
				}
			}
		}
		return sceneId ? { kind: 'scene', id: sceneId } : null;
	});

	/** What the writer opened by hand. Cleared when they follow the caret again. */
	let pinned = $state<StoryRef | null>(null);

	const target = $derived(pinned ?? cursorRef);
	const sceneRef = $derived<StoryRef | null>(
		session.selection.sceneId ? { kind: 'scene', id: session.selection.sceneId } : null
	);
	const showSceneReturn = $derived(
		target !== null && sceneRef !== null && !sameRef(target, sceneRef)
	);

	const scene = $derived(story.graph.scene(session.selection.sceneId));
	const sceneFacts = $derived(story.graph.sceneFacts(session.selection.sceneId));

	function open(ref: StoryRef): void {
		pinned = ref;
		story.select(ref);
	}

	function followCursor(): void {
		pinned = null;
		if (cursorRef) story.select(cursorRef);
	}

	/*
	 * Publish the cursor's object as the shared selection.
	 *
	 * Without this the sidecar would be the only surface that knew what the caret
	 * was on, and opening the graph or the object inspector would show whatever
	 * was selected last rather than where the writer actually is. One selection,
	 * shared, is what makes "open the graph on this character" work.
	 *
	 * A pin wins: something the writer opened by hand is not overwritten by the
	 * caret drifting.
	 */
	$effect(() => {
		if (pinned !== null) return;
		const ref = cursorRef;
		if (!ref) return;
		if (sameRef(story.selection, ref)) return;
		story.select(ref);
	});
</script>

<aside class="sidecar" aria-label="Story context">
	<header class="sidecar__head">
		<div class="sidecar__where">
			<span class="sidecar__eyebrow">
				{pinned ? 'Pinned' : 'Context'}
			</span>
			<span class="sidecar__scene">
				{#if scene}
					Scene {scene.number}
				{:else}
					No scene
				{/if}
			</span>
		</div>
		<div class="sidecar__tools">
			{#if pinned}
				<button type="button" class="sidecar__ghost" onclick={followCursor}>
					<PanelRight size={13} aria-hidden="true" />
					Follow cursor
				</button>
			{/if}
			<button type="button" class="sidecar__close" aria-label="Hide context" onclick={onclose}>
				<X size={16} aria-hidden="true" />
			</button>
		</div>
	</header>

	<div class="sidecar__body">
		{#if !target}
			<p class="sidecar__empty">
				Put the cursor in the screenplay and this panel will show what Cadence knows about where you
				are.
			</p>
		{:else}
			{#if showSceneReturn && scene}
				<button type="button" class="sidecar__return" onclick={followCursor}>
					← Back to Scene {scene.number}
				</button>
			{/if}

			<ObjectInspector
				graph={story.graph}
				{target}
				compact
				onopen={open}
				{ongoto}
				{onfindreferences}
				{oncreatedependency}
				{onrename}
			/>

			<!-- When the sidecar is showing something other than the scene, the scene
			     itself still gets a one-line footer, so the writer never loses track
			     of where the caret actually is. -->
			{#if showSceneReturn && sceneFacts}
				<div class="sidecar__foot">
					<span class="sidecar__foot-kind">{STORY_ENTITY_LABELS.scene}</span>
					<button type="button" class="sidecar__foot-link" onclick={followCursor}>
						{sceneFacts.scene.heading}
					</button>
				</div>
			{/if}
		{/if}
	</div>
</aside>

<style>
	.sidecar {
		display: flex;
		flex-direction: column;
		width: 300px;
		height: 100%;
		min-height: 0;
		border-left: 1px solid var(--color-border-subtle);
		background: color-mix(in srgb, var(--color-surface-1) 82%, transparent);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
	}

	.sidecar__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.sidecar__where {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.sidecar__eyebrow {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.11em;
		color: var(--color-text-muted);
	}

	.sidecar__scene {
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.sidecar__tools {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	.sidecar__ghost {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px var(--space-2);
		border-radius: var(--radius-full);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		background: transparent;
	}

	.sidecar__ghost:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.sidecar__close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: var(--radius-sm);
		color: var(--color-text-muted);
		background: transparent;
	}

	.sidecar__close:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.sidecar__body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}

	.sidecar__empty {
		padding: var(--space-5) var(--space-4);
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.sidecar__return {
		display: block;
		width: 100%;
		padding: var(--space-2) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		text-align: left;
		background: transparent;
	}

	.sidecar__return:hover {
		color: var(--color-accent);
	}

	.sidecar__foot {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
	}

	.sidecar__foot-kind {
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.1em;
		color: var(--color-text-muted);
	}

	.sidecar__foot-link {
		font-family: var(--font-mono);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
		text-align: left;
		background: transparent;
	}

	.sidecar__foot-link:hover {
		color: var(--color-accent);
	}
</style>
