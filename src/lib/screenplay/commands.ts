import { isSceneHeading } from './guards';
import type { ScreenplayElement, ScriptDocument } from './types';

/** Reassign sequential positions to elements in array order. */
export function reindexPositions(elements: readonly ScreenplayElement[]): ScreenplayElement[] {
	return elements.map((element, index) =>
		element.position === index ? element : { ...element, position: index }
	);
}

/**
 * Link every element to the scene started by the nearest preceding scene
 * heading. Elements before the first heading have a null scene id. This keeps
 * scene membership consistent after edits that add or move headings.
 */
export function relinkScenes(elements: readonly ScreenplayElement[]): ScreenplayElement[] {
	let currentSceneId: string | null = null;
	return elements.map((element) => {
		if (isSceneHeading(element)) {
			currentSceneId = element.sceneId ?? element.id;
			return element.sceneId === currentSceneId ? element : { ...element, sceneId: currentSceneId };
		}
		return element.sceneId === currentSceneId ? element : { ...element, sceneId: currentSceneId };
	});
}

/**
 * Produce an updated canonical document from a fresh element list, normalising
 * positions and scene links and advancing the revision and timestamp.
 */
export function buildDocument(
	base: ScriptDocument,
	elements: readonly ScreenplayElement[],
	timestamp = new Date().toISOString()
): ScriptDocument {
	const normalized = reindexPositions(relinkScenes(elements));
	return {
		...base,
		elements: normalized,
		revision: base.revision + 1,
		updatedAt: timestamp
	};
}

/**
 * Retitle a screenplay.
 *
 * A screenplay carries its title twice: as document metadata, and as the title
 * page field a reader actually sees. Updating one without the other is how a
 * project comes to be called two different things, so every rename in Cadence
 * goes through here: the editor's title bar and the library's rename alike.
 */
export function retitleDocument(
	document: ScriptDocument,
	title: string,
	timestamp = new Date().toISOString()
): ScriptDocument {
	const elements = document.elements.map((element) =>
		element.type === 'title_page_field' && element.metadata.field === 'title'
			? { ...element, text: title, updatedAt: timestamp, revision: element.revision + 1 }
			: element
	);
	return buildDocument({ ...document, title }, elements, timestamp);
}

/** Replace a single element by id, returning a new element array. */
export function replaceElement(
	elements: readonly ScreenplayElement[],
	id: string,
	updater: (element: ScreenplayElement) => ScreenplayElement
): ScreenplayElement[] {
	return elements.map((element) => (element.id === id ? updater(element) : element));
}
