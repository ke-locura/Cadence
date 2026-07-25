/**
 * Owns scene add / duplicate / move / delete / restore for the card board.
 *
 * These operations each touch two stores at once: the canonical screenplay
 * document and the per-scene workspace state (card segments, active scene).
 * Keeping the pairing here means a card board, an outline panel or a future
 * keyboard command all reorder scenes the same way, and none of them can update
 * one store while forgetting the other.
 *
 * Every function returns the scene the caller should select afterwards, so the
 * calling component owns only selection timing and menu state.
 */
import {
	addSceneAfter,
	addSceneBefore,
	deleteScene,
	deriveSceneRanges,
	moveScene,
	restoreDeletedScene,
	type DerivedScene
} from '$lib/screenplay';
import type { EditorSession } from '$lib/stores/editor-store.svelte';
import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';

export interface SceneOrderingContext {
	session: EditorSession;
	workspace: WorkspaceState;
}

/** The scene to select once the document change has been applied. */
export type SceneOrderingResult = { sceneId: string | null };

/** Create the screenplay's very first scene. */
export function addFirstScene({ session }: SceneOrderingContext): SceneOrderingResult {
	const result = addSceneBefore(session.document, null);
	session.applyCanonicalDocument(result.document);
	return { sceneId: result.sceneId };
}

/** Add an empty scene immediately before or after the active one. */
export function addSceneRelativeTo(
	{ session }: SceneOrderingContext,
	activeScene: DerivedScene,
	placement: 'before' | 'after'
): SceneOrderingResult {
	const result =
		placement === 'before'
			? addSceneBefore(session.document, activeScene.id)
			: addSceneAfter(session.document, activeScene.id);
	session.applyCanonicalDocument(result.document);
	return { sceneId: result.sceneId };
}

/**
 * Copy a scene's card (heading and outline metadata) into a new scene after it.
 *
 * Bound Script body content is deliberately not copied: the card board edits
 * outline data, and silently duplicating pages of dialogue would surprise the
 * writer. `duplicateScene` in scene-ops is the full-content operation.
 */
export function duplicateSceneCard(
	{ session }: SceneOrderingContext,
	activeScene: DerivedScene
): SceneOrderingResult {
	const result = addSceneAfter(session.document, activeScene.id);
	session.applyCanonicalDocument(result.document);

	const heading = session.document.elements.find(
		(element) =>
			element.type === 'scene_heading' && (element.sceneId ?? element.id) === result.sceneId
	);
	if (!heading) return { sceneId: result.sceneId };

	session.updateSceneMeta(heading.id, {
		text: activeScene.heading,
		summary: activeScene.summary,
		keyTakeaways: activeScene.keyTakeaways,
		cardNotes: activeScene.cardNotes,
		plannedCharacters: activeScene.plannedCharacters,
		status: activeScene.status,
		cardStatus: activeScene.cardStatus
	});
	session.notice = 'Scene card duplicated. Bound Script content was not copied.';
	return { sceneId: result.sceneId };
}

/** Move the active scene one position up or down. No-op at either end. */
export function moveSceneByOffset(
	{ session, workspace }: SceneOrderingContext,
	activeScene: DerivedScene,
	offset: -1 | 1
): SceneOrderingResult {
	const index = session.scenes.findIndex((scene) => scene.id === activeScene.id);
	const nextIndex = index + offset;
	if (nextIndex < 0 || nextIndex >= session.scenes.length) return { sceneId: null };

	session.applyCanonicalDocument(moveScene(session.document, activeScene.id, nextIndex));
	workspace.setActiveScene(activeScene.id);
	return { sceneId: activeScene.id };
}

/**
 * Delete the active scene, keeping a restorable tombstone on the session.
 *
 * The scene's card segments are captured alongside the tombstone so a restore
 * brings back the writer's card layout, not just the text.
 */
export function deleteActiveScene(
	{ session, workspace }: SceneOrderingContext,
	activeScene: DerivedScene
): SceneOrderingResult {
	const index = session.scenes.findIndex((scene) => scene.id === activeScene.id);
	const result = deleteScene(session.document, activeScene.id);

	session.recentlyDeletedScene = {
		tombstone: result.tombstone,
		cardSegments: [...(workspace.cardSegments[activeScene.id] ?? [])]
	};
	session.applyCanonicalDocument(result.document);
	workspace.removeSceneState(activeScene.id);
	session.notice = 'Scene deleted. You can restore it while this project remains open.';

	const remaining = deriveSceneRanges(result.document);
	const nextIndex = Math.min(index, Math.max(0, remaining.length - 1));
	return { sceneId: remaining[nextIndex]?.id ?? null };
}

/**
 * Restore the most recently deleted scene.
 *
 * Selection stays on whatever the writer is currently looking at if that scene
 * still exists, so an undo does not yank them away from their place.
 */
export function restoreRecentlyDeletedScene({
	session,
	workspace
}: SceneOrderingContext): SceneOrderingResult {
	const deleted = session.recentlyDeletedScene;
	if (!deleted) return { sceneId: null };

	const activeBeforeRestore = workspace.activeSceneId;
	const result = restoreDeletedScene(session.document, deleted.tombstone);
	session.applyCanonicalDocument(result.document);
	workspace.setCardSegments(result.sceneId, deleted.cardSegments);
	session.recentlyDeletedScene = null;
	session.notice = 'Scene restored.';

	const keepActive =
		activeBeforeRestore !== null &&
		deriveSceneRanges(result.document).some((scene) => scene.id === activeBeforeRestore);
	return { sceneId: keepActive ? activeBeforeRestore : result.sceneId };
}
