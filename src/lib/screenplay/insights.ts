import { deriveScenes } from './derive';
import { isDialogue } from './guards';
import { countWords } from './words';
import type { ScriptDocument } from './types';

/**
 * Shapes the screenplay's own numbers into things a chart can draw: how each
 * scene spends its words, and who carries the dialogue. Pure derivation from
 * the canonical document, so every bar on screen is a fact about the script.
 */

export interface SceneRhythmEntry {
	sceneId: string;
	number: number;
	heading: string;
	words: number;
	/** Words of dialogue as a share of the scene's words, 0 to 1. */
	dialogueShare: number;
}

/** Per-scene word weight and dialogue lean, in script order. */
export function sceneRhythm(document: ScriptDocument): SceneRhythmEntry[] {
	const scenes = deriveScenes(document);
	const byElement = new Map(document.elements.map((element) => [element.id, element]));

	return scenes.map((scene) => {
		let words = 0;
		let dialogueWords = 0;
		for (const elementId of scene.elementIds) {
			const element = byElement.get(elementId);
			if (!element || element.archived) continue;
			const count = countWords(element.text);
			words += count;
			if (isDialogue(element)) dialogueWords += count;
		}
		return {
			sceneId: scene.id,
			number: scene.number,
			heading: scene.heading,
			words,
			dialogueShare: words === 0 ? 0 : dialogueWords / words
		};
	});
}

export interface ScreenTimeEntry {
	name: string;
	/** Words this character speaks. */
	words: number;
	/** Scenes in which the character speaks at least once. */
	scenes: number;
	/** Share of all spoken words, 0 to 1. */
	share: number;
}

/**
 * Who carries the script, measured by spoken words. Names are grouped
 * case-insensitively because cues are conventionally set in capitals but old
 * drafts are not always consistent about it.
 */
export function characterScreenTime(document: ScriptDocument, limit = 6): ScreenTimeEntry[] {
	interface Tally {
		name: string;
		words: number;
		scenes: Set<string | null>;
	}
	const tallies = new Map<string, Tally>();
	let currentCue: string | null = null;
	let spokenWords = 0;

	// Dialogue belongs to the most recent character cue, which is how the
	// format itself assigns speech.
	for (const element of document.elements) {
		if (element.archived) continue;
		if (element.type === 'character') {
			currentCue = element.metadata.name.trim() || null;
			continue;
		}
		if (isDialogue(element) && currentCue) {
			const key = currentCue.toUpperCase();
			const tally = tallies.get(key) ?? { name: currentCue, words: 0, scenes: new Set() };
			tally.words += countWords(element.text);
			tally.scenes.add(element.sceneId);
			tallies.set(key, tally);
			spokenWords += countWords(element.text);
			continue;
		}
		// Anything except a parenthetical between cue and speech ends the cue.
		if (element.type !== 'parenthetical') currentCue = null;
	}

	return [...tallies.values()]
		.filter((tally) => tally.words > 0)
		.sort((a, b) => b.words - a.words)
		.slice(0, Math.max(0, limit))
		.map((tally) => ({
			name: tally.name,
			words: tally.words,
			scenes: tally.scenes.size,
			share: spokenWords === 0 ? 0 : tally.words / spokenWords
		}));
}
