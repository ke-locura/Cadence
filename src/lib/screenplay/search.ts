/**
 * Find and replace over canonical screenplay text.
 *
 * These are pure functions over a document so the matching and replacement
 * rules can be tested without an editor, a browser or a database.
 */
import { replaceElement } from './commands';
import type { ScriptDocument } from './types';

export interface SearchMatch {
	elementId: string;
	/** Offset into the element's text. */
	start: number;
	length: number;
}

export interface SearchQuery {
	query: string;
	caseSensitive: boolean;
}

/**
 * All matches in reading order.
 *
 * Overlapping matches are not reported: after a hit the scan resumes past it,
 * so replacing every match can never consume the same characters twice.
 */
export function findMatches(document: ScriptDocument, search: SearchQuery): SearchMatch[] {
	if (search.query.length === 0) return [];

	const needle = search.caseSensitive ? search.query : search.query.toLowerCase();
	const matches: SearchMatch[] = [];
	const ordered = [...document.elements].sort((a, b) => a.position - b.position);

	for (const element of ordered) {
		const haystack = search.caseSensitive ? element.text : element.text.toLowerCase();
		let index = haystack.indexOf(needle);
		while (index !== -1) {
			matches.push({ elementId: element.id, start: index, length: search.query.length });
			index = haystack.indexOf(needle, index + Math.max(1, search.query.length));
		}
	}
	return matches;
}

function spliceText(text: string, match: SearchMatch, replacement: string): string {
	return text.slice(0, match.start) + replacement + text.slice(match.start + match.length);
}

/** Replace a single match, returning the document's new element list. */
export function replaceMatch(
	document: ScriptDocument,
	match: SearchMatch,
	replacement: string
): ScriptDocument['elements'] {
	return replaceElement(document.elements, match.elementId, (element) => ({
		...element,
		text: spliceText(element.text, match, replacement)
	}));
}

/**
 * Replace every match, returning the document's new element list.
 *
 * Matches within an element are applied from the end backwards so that earlier
 * offsets stay valid as the text length changes.
 */
export function replaceAllMatches(
	document: ScriptDocument,
	matches: readonly SearchMatch[],
	replacement: string
): ScriptDocument['elements'] {
	const byElement = new Map<string, SearchMatch[]>();
	for (const match of matches) {
		const existing = byElement.get(match.elementId);
		if (existing) existing.push(match);
		else byElement.set(match.elementId, [match]);
	}

	let elements = [...document.elements];
	for (const [elementId, elementMatches] of byElement) {
		elements = replaceElement(elements, elementId, (element) => {
			let text = element.text;
			for (const match of [...elementMatches].sort((a, b) => b.start - a.start)) {
				text = spliceText(text, match, replacement);
			}
			return { ...element, text };
		});
	}
	return elements;
}
