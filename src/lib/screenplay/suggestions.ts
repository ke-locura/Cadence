import { CHARACTER_EXTENSIONS, type CharacterExtension, type ElementType } from './constants';
import { suggestCharacters } from './characters';
import {
	hasScenePrefix,
	parseSceneHeading,
	suggestScenePrefixes,
	suggestTimeOfDay
} from './scene-heading';
import { suggestTransitions } from './transitions';
import type { ScriptDocument } from './types';

export type SuggestionKind =
	| 'none'
	| 'scene-prefix'
	| 'scene-location'
	| 'scene-time'
	| 'character'
	| 'character-extension'
	| 'transition';

export interface SuggestionItem {
	id: string;
	/** Text shown in the menu. */
	label: string;
	/** Full replacement text for the current block when accepted. */
	value: string;
	/** Optional secondary detail (usage counts, category). */
	hint?: string;
}

export interface SuggestionResult {
	kind: SuggestionKind;
	query: string;
	items: SuggestionItem[];
}

const EMPTY: SuggestionResult = { kind: 'none', query: '', items: [] };

function prefixString(text: string): string | null {
	const parsed = parseSceneHeading(text);
	return parsed.interiorExterior;
}

function sceneHeadingSuggestions(
	document: ScriptDocument,
	text: string,
	excludeElementId: string | null
): SuggestionResult {
	if (!hasScenePrefix(text)) {
		const query = text.trim();
		return {
			kind: 'scene-prefix',
			query,
			items: suggestScenePrefixes(query).map((prefix) => ({
				id: `prefix-${prefix}`,
				label: prefix,
				value: `${prefix} `
			}))
		};
	}

	const prefix = prefixString(text) ?? '';
	const afterPrefix = text.slice(prefix.length);

	const separators = [...afterPrefix.matchAll(/\s[-\u2013\u2014]\s/gu)];
	const separator = separators.at(-1);
	if (separator?.index !== undefined) {
		const timeQuery = afterPrefix.slice(separator.index + separator[0].length);
		const absoluteSeparatorIndex = prefix.length + separator.index;
		const head = text.slice(0, absoluteSeparatorIndex);
		return {
			kind: 'scene-time',
			query: timeQuery.trim(),
			items: suggestTimeOfDay(timeQuery).map((time) => ({
				id: `time-${time}`,
				label: time,
				value: `${head} - ${time}`
			}))
		};
	}

	const locationQuery = afterPrefix.trim();
	const locationUsage = new Map<
		string,
		{ name: string; timeOfDay: string | null; count: number; lastPosition: number }
	>();
	for (const element of document.elements) {
		if (element.type !== 'scene_heading' || element.id === excludeElementId) continue;
		const parsed = parseSceneHeading(element.text);
		if (!parsed.location) continue;
		const key = `${parsed.location}\u0000${parsed.timeOfDay ?? ''}`;
		const existing = locationUsage.get(key);
		if (existing) {
			existing.count += 1;
			existing.lastPosition = Math.max(existing.lastPosition, element.position);
		} else {
			locationUsage.set(key, {
				name: parsed.location,
				timeOfDay: parsed.timeOfDay,
				count: 1,
				lastPosition: element.position
			});
		}
	}
	const locations = [...locationUsage.values()]
		.filter(
			(item) => locationQuery.length === 0 || item.name.includes(locationQuery.trim().toUpperCase())
		)
		.sort(
			(a, b) => b.lastPosition - a.lastPosition || b.count - a.count || a.name.localeCompare(b.name)
		);

	return {
		kind: 'scene-location',
		query: locationQuery,
		items: locations.map((item) => ({
			id: `location-${item.name}-${item.timeOfDay ?? 'time'}`,
			label: item.timeOfDay ? `${item.name} - ${item.timeOfDay}` : item.name,
			value: `${prefix} ${item.name}${item.timeOfDay ? ` - ${item.timeOfDay}` : ' - '}`,
			hint: item.count > 1 ? `${item.count} uses` : 'location'
		}))
	};
}

function characterSuggestions(
	document: ScriptDocument,
	text: string,
	excludeElementId: string | null
): SuggestionResult {
	const parenIndex = text.indexOf('(');
	if (parenIndex !== -1) {
		const name = text.slice(0, parenIndex).trim().toUpperCase();
		const fragment = text
			.slice(parenIndex + 1)
			.replace(/\)\s*$/, '')
			.trim()
			.toUpperCase();
		const matches = CHARACTER_EXTENSIONS.filter(
			(extension) => fragment.length === 0 || extension.startsWith(fragment)
		);
		return {
			kind: 'character-extension',
			query: fragment,
			items: matches.map((extension: CharacterExtension) => ({
				id: `ext-${extension}`,
				label: `${name} (${extension})`,
				value: `${name} (${extension})`,
				hint: 'extension'
			}))
		};
	}

	const query = text.trim().toUpperCase();
	const usage = suggestCharacters(document, query, excludeElementId);
	const items: SuggestionItem[] = [];
	for (const character of usage) {
		items.push({
			id: `char-${character.name}`,
			label: character.name,
			value: character.name,
			hint: character.count > 0 ? `${character.count}×` : undefined
		});
		for (const extension of character.extensions) {
			items.push({
				id: `char-${character.name}-${extension}`,
				label: `${character.name} (${extension})`,
				value: `${character.name} (${extension})`,
				hint: 'extension'
			});
		}
	}
	return { kind: 'character', query, items };
}

function transitionSuggestions(text: string): SuggestionResult {
	const query = text.trim();
	return {
		kind: 'transition',
		query,
		items: suggestTransitions(query).map((transition) => ({
			id: `transition-${transition}`,
			label: transition,
			value: transition
		}))
	};
}

/**
 * Resolve the suggestion menu for the active block given its type and text.
 * All suggestion state derives from the canonical document so menus stay in
 * sync with what the writer has already written.
 */
export function getSuggestions(
	document: ScriptDocument,
	elementType: ElementType,
	text: string,
	options: { activeElementId?: string | null } = {}
): SuggestionResult {
	const excludeElementId = options.activeElementId ?? null;
	switch (elementType) {
		case 'scene_heading':
			return sceneHeadingSuggestions(document, text, excludeElementId);
		case 'character':
			return characterSuggestions(document, text, excludeElementId);
		case 'transition':
			return transitionSuggestions(text);
		default:
			return EMPTY;
	}
}
