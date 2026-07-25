import type { CardStatus, InteriorExterior, LocationUsage, SceneStatus } from './constants';
import { isCharacterCue, isSceneHeading, sortElementsByPosition } from './guards';
import { estimateElementPages } from './pagination';
import { parseSceneHeading } from './scene-heading';
import type { ScreenplayElement, ScriptDocument } from './types';

export interface DerivedScene {
	/** Stable scene id from the heading element, when present. */
	id: string;
	headingElementId: string;
	/** 1-indexed sequential number derived from document order. */
	number: number;
	heading: string;
	interiorExterior: InteriorExterior | null;
	location: string | null;
	timeOfDay: string | null;
	sceneNumber: string | null;
	summary: string | null;
	keyTakeaways: string[];
	cardNotes: string | null;
	plannedCharacters: string[];
	status: SceneStatus;
	cardStatus: CardStatus;
	page: number;
	characters: string[];
	elementIds: string[];
}

/**
 * Derive the ordered list of scenes from scene-heading elements. Every value
 * here is recomputed from the canonical document so there is a single source of
 * truth for the outline, inspectors and statistics.
 */
export function deriveScenes(
	document: ScriptDocument,
	pages: ReadonlyMap<string, number> = estimateElementPages(document)
): DerivedScene[] {
	const ordered = sortElementsByPosition(document.elements);
	const scenes: DerivedScene[] = [];
	let current: DerivedScene | null = null;
	let seenCharacters = new Set<string>();

	for (const element of ordered) {
		if (isSceneHeading(element)) {
			const parsed = parseSceneHeading(element.text);
			seenCharacters = new Set<string>();
			current = {
				id: element.sceneId ?? element.id,
				headingElementId: element.id,
				number: scenes.length + 1,
				heading: element.text.trim() || 'Untitled scene',
				interiorExterior: element.metadata.interiorExterior ?? parsed.interiorExterior,
				location: element.metadata.location ?? parsed.location,
				timeOfDay: element.metadata.timeOfDay ?? parsed.timeOfDay,
				sceneNumber: element.metadata.sceneNumber,
				summary: element.metadata.summary,
				keyTakeaways: [...element.metadata.keyTakeaways],
				cardNotes: element.metadata.cardNotes,
				plannedCharacters: [...element.metadata.plannedCharacters],
				status: element.metadata.status,
				cardStatus: element.metadata.cardStatus,
				page: pages.get(element.id) ?? 1,
				characters: [],
				elementIds: [element.id]
			};
			scenes.push(current);
			continue;
		}

		if (!current) continue;
		current.elementIds.push(element.id);
		if (isCharacterCue(element)) {
			const name = element.metadata.name.trim().toUpperCase();
			if (name.length > 0 && !seenCharacters.has(name)) {
				seenCharacters.add(name);
				current.characters.push(name);
			}
		}
	}

	return scenes;
}

export interface DerivedLocation {
	name: string;
	usage: LocationUsage;
	sceneCount: number;
	sceneIds: string[];
	interiorCount: number;
	exteriorCount: number;
}

function usageFromPrefix(
	prefix: InteriorExterior | null
): 'interior' | 'exterior' | 'both' | 'unknown' {
	switch (prefix) {
		case 'INT.':
			return 'interior';
		case 'EXT.':
			return 'exterior';
		case 'INT./EXT.':
		case 'EXT./INT.':
		case 'I/E.':
			return 'both';
		default:
			return 'unknown';
	}
}

/** Derive locations and their interior/exterior usage from scene headings. */
export function deriveLocations(
	document: ScriptDocument,
	scenes: readonly DerivedScene[] = deriveScenes(document)
): DerivedLocation[] {
	const byName = new Map<string, DerivedLocation>();
	for (const scene of scenes) {
		if (!scene.location) continue;
		const key = scene.location.toUpperCase();
		let location = byName.get(key);
		if (!location) {
			location = {
				name: key,
				usage: 'unknown',
				sceneCount: 0,
				sceneIds: [],
				interiorCount: 0,
				exteriorCount: 0
			};
			byName.set(key, location);
		}
		location.sceneCount += 1;
		location.sceneIds.push(scene.id);
		const usage = usageFromPrefix(scene.interiorExterior);
		if (usage === 'interior' || usage === 'both') location.interiorCount += 1;
		if (usage === 'exterior' || usage === 'both') location.exteriorCount += 1;
	}

	for (const location of byName.values()) {
		const interior = location.interiorCount > 0;
		const exterior = location.exteriorCount > 0;
		location.usage =
			interior && exterior ? 'both' : interior ? 'interior' : exterior ? 'exterior' : 'unknown';
	}

	return [...byName.values()];
}

export interface OutlineEntry {
	sceneId: string;
	headingElementId: string;
	number: number;
	heading: string;
	page: number;
}

/** A lightweight projection of scenes for the outline panel. */
export function deriveOutline(
	document: ScriptDocument,
	scenes: readonly DerivedScene[] = deriveScenes(document)
): OutlineEntry[] {
	return scenes.map((scene) => ({
		sceneId: scene.id,
		headingElementId: scene.headingElementId,
		number: scene.number,
		heading: scene.heading,
		page: scene.page
	}));
}

/** All character cue elements grouped for the character panel. */
export function firstElementOfScene(
	document: ScriptDocument,
	sceneId: string
): ScreenplayElement | undefined {
	return sortElementsByPosition(document.elements).find(
		(element) => isSceneHeading(element) && (element.sceneId ?? element.id) === sceneId
	);
}
