import { describe, expect, it } from 'vitest';
import { findMatches, replaceAllMatches, replaceMatch } from './search';
import { createAction, createDialogue, createScriptDocument } from './factories';
import type { ScriptDocument } from './types';

function documentWith(texts: readonly string[]): ScriptDocument {
	return createScriptDocument({
		id: 'doc-1',
		projectId: 'project-1',
		title: 'Search Fixture',
		elements: texts.map((text, index) =>
			createAction({ id: `element-${index}`, position: index, text })
		)
	});
}

describe('screenplay search', () => {
	it('finds matches in reading order regardless of stored element order', () => {
		const document = createScriptDocument({
			id: 'doc-1',
			projectId: 'project-1',
			title: 'Out Of Order',
			elements: [
				createAction({ id: 'second', position: 1, text: 'RAIN falls.' }),
				createAction({ id: 'first', position: 0, text: 'RAIN begins.' })
			]
		});

		expect(findMatches(document, { query: 'RAIN', caseSensitive: true })).toEqual([
			{ elementId: 'first', start: 0, length: 4 },
			{ elementId: 'second', start: 0, length: 4 }
		]);
	});

	it('honours case sensitivity', () => {
		const document = documentWith(['Rain rain RAIN']);

		expect(findMatches(document, { query: 'rain', caseSensitive: true })).toEqual([
			{ elementId: 'element-0', start: 5, length: 4 }
		]);
		expect(findMatches(document, { query: 'rain', caseSensitive: false })).toHaveLength(3);
	});

	it('returns no matches for an empty query', () => {
		expect(findMatches(documentWith(['anything']), { query: '', caseSensitive: false })).toEqual(
			[]
		);
	});

	it('does not report overlapping matches', () => {
		// "aaaa" contains three overlapping "aa" runs but only two replaceable ones.
		const document = documentWith(['aaaa']);
		const matches = findMatches(document, { query: 'aa', caseSensitive: true });

		expect(matches).toEqual([
			{ elementId: 'element-0', start: 0, length: 2 },
			{ elementId: 'element-0', start: 2, length: 2 }
		]);
	});

	it('replaces a single match without disturbing surrounding text', () => {
		const document = documentWith(['The RAIN in Spain']);
		const [match] = findMatches(document, { query: 'RAIN', caseSensitive: true });

		const elements = replaceMatch(document, match, 'SNOW');

		expect(elements.find((element) => element.id === 'element-0')?.text).toBe('The SNOW in Spain');
	});

	it('replaces every match in one element even when the replacement changes length', () => {
		// Regression: replacing left-to-right invalidates later offsets. Longer and
		// shorter replacements must both land in the right places.
		const document = documentWith(['ab ab ab']);
		const matches = findMatches(document, { query: 'ab', caseSensitive: true });

		expect(
			replaceAllMatches(document, matches, 'xyz').find((element) => element.id === 'element-0')
				?.text
		).toBe('xyz xyz xyz');
		expect(
			replaceAllMatches(document, matches, 'q').find((element) => element.id === 'element-0')?.text
		).toBe('q q q');
	});

	it('replaces matches across multiple elements at once', () => {
		const document = documentWith(['RAIN one', 'no match', 'RAIN two']);
		const matches = findMatches(document, { query: 'RAIN', caseSensitive: true });

		const elements = replaceAllMatches(document, matches, 'SNOW');

		expect(elements.map((element) => element.text)).toEqual(['SNOW one', 'no match', 'SNOW two']);
	});

	it('leaves the source document untouched when replacing', () => {
		const document = documentWith(['RAIN']);
		const matches = findMatches(document, { query: 'RAIN', caseSensitive: true });

		replaceAllMatches(document, matches, 'SNOW');

		expect(document.elements[0].text).toBe('RAIN');
	});

	it('matches dialogue text as well as action text', () => {
		const document = createScriptDocument({
			id: 'doc-1',
			projectId: 'project-1',
			title: 'Dialogue',
			elements: [
				createAction({ id: 'action', position: 0, text: 'She waits.' }),
				createDialogue({ id: 'line', position: 1, text: 'She never waits.' })
			]
		});

		expect(findMatches(document, { query: 'waits', caseSensitive: true })).toEqual([
			{ elementId: 'action', start: 4, length: 5 },
			{ elementId: 'line', start: 10, length: 5 }
		]);
	});
});
