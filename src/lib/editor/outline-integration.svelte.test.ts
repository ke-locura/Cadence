import { describe, expect, it } from 'vitest';
import { WorkspaceState } from '$lib/stores/workspace-store.svelte';
import { createDefaultWorkspaceRecord } from '$lib/workspace/schema';
import { deriveScenes, moveScene } from '$lib/screenplay';
import { buildTestScreenplay } from '$lib/translate/test-screenplay';
import { findCollisions, matches, shortcut } from '$lib/shortcuts/registry';

/**
 * Outline and script as one workspace.
 *
 * The claim worth defending is not that a panel opens. It is that the outline
 * and the pages can never disagree, because the outline stores nothing: every
 * card is derived from the canonical document, and reordering moves the scene
 * in that document rather than in a parallel list.
 *
 * The identity rule is the sharpest part. Scene numbers are a rendering of
 * position; scene ids are identity. A reorder must change the first and preserve
 * the second, or the script is orphaned from its own outline.
 */

describe('the outline toggle', () => {
	it('opens the outline beside the screenplay', () => {
		const workspace = new WorkspaceState(createDefaultWorkspaceRecord('project-1'));
		expect(workspace.inspectorOpen).toBe(false);

		workspace.toggleOutline();
		expect(workspace.inspectorOpen).toBe(true);
		expect(workspace.activeView).toBe('outline');
	});

	it('puts it away when it is already showing', () => {
		const workspace = new WorkspaceState(createDefaultWorkspaceRecord('project-1'));
		workspace.toggleOutline();
		workspace.toggleOutline();
		expect(workspace.inspectorOpen).toBe(false);
		expect(workspace.activeView).toBe('script');
	});

	/**
	 * The key means "I want the outline". Pressing it while the runtime panel is
	 * open should bring the outline forward, not close the panel and answer a
	 * question nobody asked.
	 */
	it('brings the outline forward from another panel rather than closing', () => {
		const workspace = new WorkspaceState(createDefaultWorkspaceRecord('project-1'));
		workspace.selectView('runtime');
		expect(workspace.activeView).toBe('runtime');

		workspace.toggleOutline();
		expect(workspace.inspectorOpen).toBe(true);
		expect(workspace.activeView).toBe('outline');
	});
});

describe('the outline shortcut', () => {
	it('is registered and collides with nothing', () => {
		expect(findCollisions()).toEqual([]);
		expect(shortcut('outline').chord).toEqual({ mod: true, alt: true, key: 'o' });
	});

	it('answers to Mod+Alt+O and not to Mod+O', () => {
		const chord = shortcut('outline').chord;
		const press = (init: Partial<KeyboardEvent>) =>
			({
				key: 'o',
				ctrlKey: false,
				metaKey: false,
				shiftKey: false,
				altKey: false,
				...init
			}) as KeyboardEvent;

		expect(matches(press({ ctrlKey: true, altKey: true }), chord)).toBe(true);
		expect(matches(press({ ctrlKey: true }), chord)).toBe(false);
	});
});

describe('scene cards come from the document', () => {
	it('lists every scene in document order', () => {
		const scenes = deriveScenes(buildTestScreenplay());
		expect(scenes.map((scene) => scene.number)).toEqual([1, 2, 3]);
		expect(scenes[0].heading).toContain('GITTES');
	});

	it('carries the cast a card can show, without inventing one', () => {
		const scenes = deriveScenes(buildTestScreenplay());
		expect(scenes[0].characters).toContain('GITTES');
		// The last scene has no dialogue, so its card shows no cast rather than
		// borrowing the previous scene's.
		expect(scenes[2].characters).toEqual([]);
	});

	it('reflects a changed heading without the card storing anything', () => {
		const document = buildTestScreenplay();
		const edited = {
			...document,
			elements: document.elements.map((element) =>
				element.id === 'sh-2' ? { ...element, text: 'EXT. HARBOUR - DAWN' } : element
			)
		};
		expect(deriveScenes(edited)[1].heading).toBe('EXT. HARBOUR - DAWN');
	});
});

describe('reordering keeps identity', () => {
	it('changes the numbers and preserves the ids', () => {
		const document = buildTestScreenplay();
		const before = deriveScenes(document);
		const firstId = before[0].id;
		const secondId = before[1].id;

		const moved = moveScene(document, firstId, 1);
		const after = deriveScenes(moved);

		// The same scenes, in the other order, with their ids intact.
		expect(after.map((scene) => scene.id)).toEqual([secondId, firstId, before[2].id]);
		// Numbers are position, so they follow rather than travel with the scene.
		expect(after.map((scene) => scene.number)).toEqual([1, 2, 3]);
	});

	it('keeps every scene and every element', () => {
		const document = buildTestScreenplay();
		const moved = moveScene(document, deriveScenes(document)[0].id, 1);

		expect(moved.elements).toHaveLength(document.elements.length);
		expect(deriveScenes(moved)).toHaveLength(deriveScenes(document).length);
		expect(new Set(moved.elements.map((element) => element.id)).size).toBe(moved.elements.length);
	});

	it('carries the scene’s own content with it', () => {
		const document = buildTestScreenplay();
		const moved = moveScene(document, 'scene-1', 1);
		const scenes = deriveScenes(moved);
		const gittes = scenes.find((scene) => scene.id === 'scene-1');

		// The dialogue that belonged to scene one is still in scene one.
		expect(gittes?.characters).toContain('GITTES');
	});

	it('does not modify the document it was given', () => {
		const document = buildTestScreenplay();
		const order = document.elements.map((element) => element.id);
		moveScene(document, 'scene-1', 1);
		expect(document.elements.map((element) => element.id)).toEqual(order);
	});
});
