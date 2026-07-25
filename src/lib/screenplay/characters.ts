import { CHARACTER_EXTENSIONS, type CharacterExtension } from './constants';
import { isCharacterCue, isDialogue } from './guards';
import type { ScreenplayElement, ScriptDocument } from './types';

export interface ParsedCharacterCue {
	name: string;
	extension: CharacterExtension | null;
}

const EXTENSION_SET = new Set<string>(CHARACTER_EXTENSIONS);

/**
 * Separate a canonical character name from a trailing extension such as
 * "(V.O.)". Only recognised extensions are split off; an unrecognised
 * parenthetical is left as part of the name so nothing is silently dropped.
 */
export function parseCharacterCue(raw: string): ParsedCharacterCue {
	const text = raw.trim().replace(/\s+/g, ' ').replace(/[’‘]/gu, "'");
	const match = text.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
	if (match) {
		const extension = match[2].trim().toUpperCase();
		if (EXTENSION_SET.has(extension)) {
			return { name: match[1].trim().toUpperCase(), extension: extension as CharacterExtension };
		}
	}
	return { name: text.toUpperCase(), extension: null };
}

/** Build the display form of a character cue, e.g. "MAYA (V.O.)". */
export function formatCharacterCue(name: string, extension: CharacterExtension | null): string {
	return extension ? `${name.toUpperCase()} (${extension})` : name.toUpperCase();
}

export interface CharacterUsage {
	name: string;
	count: number;
	dialogueCount: number;
	extensions: CharacterExtension[];
	firstElementId: string;
	firstSceneId: string | null;
	lastPosition: number;
}

/**
 * Aggregate every character cue in the document into canonical usage records.
 * Extensions are tracked separately from the canonical name so "MAYA" and
 * "MAYA (V.O.)" resolve to a single character.
 */
export function collectCharacterUsage(
	document: ScriptDocument,
	excludeElementId: string | null = null
): CharacterUsage[] {
	const byName = new Map<string, CharacterUsage>();
	const ordered = [...document.elements].sort((a, b) => a.position - b.position);

	ordered.forEach((element, index) => {
		if (!isCharacterCue(element)) return;
		if (element.id === excludeElementId) return;
		const name = element.metadata.name.trim().toUpperCase();
		if (name.length === 0) return;

		let usage = byName.get(name);
		if (!usage) {
			usage = {
				name,
				count: 0,
				dialogueCount: 0,
				extensions: [],
				firstElementId: element.id,
				firstSceneId: element.sceneId,
				lastPosition: element.position
			};
			byName.set(name, usage);
		}

		usage.count += 1;
		usage.lastPosition = element.position;
		if (element.metadata.extension && !usage.extensions.includes(element.metadata.extension)) {
			usage.extensions.push(element.metadata.extension);
		}

		const next = ordered[index + 1];
		if (next && isDialogue(next)) usage.dialogueCount += 1;
	});

	return [...byName.values()];
}

/**
 * Rank character suggestions by frequency and then by how recently they were
 * used, rather than alphabetically, so the writer's active cast surfaces first.
 */
export function suggestCharacters(
	document: ScriptDocument,
	input: string,
	excludeElementId: string | null = null
): CharacterUsage[] {
	const needle = input.trim().toUpperCase();
	const usage = collectCharacterUsage(document, excludeElementId);
	const score = (name: string): number => {
		if (needle.length === 0) return 0;
		if (name === needle) return 0;
		if (name.startsWith(needle)) return 1;
		if (name.includes(needle)) return 2;
		let cursor = 0;
		for (const character of name) {
			if (character === needle[cursor]) cursor += 1;
			if (cursor === needle.length) return 3;
		}
		return Number.POSITIVE_INFINITY;
	};
	const filtered = usage.filter((item) => Number.isFinite(score(item.name)));
	return filtered.sort((a, b) => {
		const quality = score(a.name) - score(b.name);
		if (quality !== 0) return quality;
		if (b.lastPosition !== a.lastPosition) return b.lastPosition - a.lastPosition;
		if (b.count !== a.count) return b.count - a.count;
		return a.name.localeCompare(b.name);
	});
}

/** Canonical, de-duplicated character names in first-appearance order. */
export function collectCharacterNames(elements: readonly ScreenplayElement[]): string[] {
	const seen = new Set<string>();
	const names: string[] = [];
	for (const element of [...elements].sort((a, b) => a.position - b.position)) {
		if (!isCharacterCue(element)) continue;
		const name = element.metadata.name.trim().toUpperCase();
		if (name.length > 0 && !seen.has(name)) {
			seen.add(name);
			names.push(name);
		}
	}
	return names;
}
