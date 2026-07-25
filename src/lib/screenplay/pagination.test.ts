import { describe, expect, it } from 'vitest';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createNote,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	paginateDocument,
	screenplayLayoutCssText,
	screenplayTextColumns,
	US_LETTER_LAYOUT
} from './index';

describe('deterministic screenplay pagination', () => {
	it('uses fixed screenplay columns shared with editor CSS', () => {
		const pageLeft = US_LETTER_LAYOUT.page.marginLeftPt;
		expect(pageLeft + US_LETTER_LAYOUT.elements.action.indentPt).toBe(108);
		expect(pageLeft + US_LETTER_LAYOUT.elements.dialogue.indentPt).toBe(180);
		expect(pageLeft + US_LETTER_LAYOUT.elements.parenthetical.indentPt).toBe(216);
		expect(pageLeft + US_LETTER_LAYOUT.elements.character.indentPt).toBe(252);
		expect(pageLeft + US_LETTER_LAYOUT.elements.transition.indentPt).toBe(396);
		expect(US_LETTER_LAYOUT.elements.character.alignment).toBe('left');

		const css = screenplayLayoutCssText();
		expect(css).toContain('--sp-character-indent:192px');
		expect(css).toContain('--sp-dialogue-width:336px');
		expect(css).toContain('--sp-parenthetical-width:240px');
	});

	it('places cue, parenthetical, and dialogue in independent fixed-width columns', () => {
		const document = createScriptDocument({
			elements: [
				createCharacterCue({ id: 'cue', position: 0, text: 'A VERY LONG CHARACTER NAME' }),
				createParenthetical({ id: 'paren', position: 1, text: '(quietly)', characterId: 'cue' }),
				createDialogue({ id: 'line', position: 2, text: 'This line stays beneath the cue.' })
			]
		});
		const fragments = paginateDocument(document).pages[0].fragments;
		const cue = fragments.find((fragment) => fragment.sourceElementId === 'cue');
		const parenthetical = fragments.find((fragment) => fragment.sourceElementId === 'paren');
		const dialogue = fragments.find((fragment) => fragment.sourceElementId === 'line');
		expect(cue).toMatchObject({ indentPt: 144, widthPt: 216, alignment: 'left' });
		expect(parenthetical).toMatchObject({ indentPt: 108, widthPt: 180, alignment: 'left' });
		expect(parenthetical?.text).toBe('(quietly)');
		expect(dialogue).toMatchObject({ indentPt: 72, widthPt: 252, alignment: 'left' });
	});

	it('returns the same structured pages for the same canonical document', () => {
		const document = createScriptDocument({
			elements: [
				createSceneHeading({ id: 'scene', position: 0, text: 'INT. ROOM - DAY' }),
				createAction({ id: 'action', position: 1, text: 'A quiet room.' })
			]
		});
		expect(paginateDocument(document)).toEqual(paginateDocument(document));
		expect(paginateDocument(document).elementPlacements.scene.pageNumbers).toEqual([1]);
	});

	it('generates a metadata title page only when a PDF consumer requests it', () => {
		const document = createScriptDocument({
			id: 'metadata-title',
			title: 'Midnight Run',
			metadata: { author: 'A. Writer' },
			elements: [createAction({ id: 'body', position: 0, text: 'A door opens.' })]
		});
		const regular = paginateDocument(document);
		const withTitle = paginateDocument(document, US_LETTER_LAYOUT, {
			includeGeneratedTitlePage: true
		});

		expect(regular.pages.map((page) => page.kind)).toEqual(['script']);
		expect(withTitle.pages.map((page) => page.kind)).toEqual(['title', 'script']);
		expect(withTitle.pages[0].fragments.map((fragment) => fragment.text)).toEqual([
			'Midnight Run',
			'Written by',
			'A. Writer'
		]);
	});

	it('does not let excluded production notes consume screenplay pages', () => {
		const document = createScriptDocument({
			elements: [
				createNote({
					id: 'production-note',
					position: 0,
					text: Array.from({ length: 80 }, () => 'Hidden production instruction.').join('\n'),
					metadata: { noteKind: 'production' }
				}),
				createAction({ id: 'visible-action', position: 1, text: 'The actual screenplay.' })
			]
		});
		const excluded = paginateDocument(document);
		const included = paginateDocument(document, US_LETTER_LAYOUT, {
			includeProductionNotes: true
		});

		expect(excluded.pageCount).toBe(1);
		expect(excluded.elementPlacements['production-note']).toBeUndefined();
		expect(included.pageCount).toBeGreaterThan(1);
		expect(included.elementPlacements['production-note']).toBeDefined();
	});

	it('forces content after a manual break onto a new page', () => {
		const document = createScriptDocument({
			elements: [
				createAction({ id: 'before', position: 0, text: 'Before.' }),
				createPageBreak({ id: 'break', position: 1 }),
				createAction({ id: 'after', position: 2, text: 'After.' })
			]
		});
		const result = paginateDocument(document);
		expect(result.pageCount).toBe(2);
		expect(result.elementPlacements.after.pageNumbers).toEqual([2]);
	});

	it("splits long dialogue with generated MORE and CONT'D fragments", () => {
		const dialogue = Array.from({ length: 900 }, (_, index) => `word${index}`).join(' ');
		const document = createScriptDocument({
			elements: [
				createCharacterCue({
					id: 'cue',
					position: 0,
					text: 'MARA',
					metadata: { name: 'MARA' }
				}),
				createDialogue({ id: 'speech', position: 1, text: dialogue })
			]
		});
		const result = paginateDocument(document);
		expect(result.pageCount).toBeGreaterThan(1);
		expect(result.continuationFragments.some((fragment) => fragment.generated === 'more')).toBe(
			true
		);
		expect(
			result.continuationFragments.some(
				(fragment) =>
					fragment.generated === 'continued_character' && fragment.text === "MARA (CONT'D)"
			)
		).toBe(true);
		expect(document.elements.some((element) => element.text.includes('(MORE)'))).toBe(false);
	});

	it('keeps cue, parenthetical, dialogue, and MORE inside the printable page', () => {
		const document = createScriptDocument({
			elements: [
				createAction({
					id: 'page-filler',
					position: 0,
					text: Array.from({ length: 50 }, () => 'beat').join('\n')
				}),
				createCharacterCue({
					id: 'boundary-cue',
					position: 1,
					text: 'MARA',
					metadata: { name: 'MARA' }
				}),
				createParenthetical({ id: 'boundary-paren', position: 2, text: 'quietly' }),
				createDialogue({
					id: 'boundary-dialogue',
					position: 3,
					text: ['First line.', 'Second line.', 'Third line.', 'Fourth line.'].join('\n')
				})
			]
		});
		const result = paginateDocument(document);
		const cuePage = result.elementPlacements['boundary-cue'].pageNumbers[0];

		expect(cuePage).toBe(2);
		expect(result.elementPlacements['boundary-paren'].pageNumbers).toContain(cuePage);
		expect(result.elementPlacements['boundary-dialogue'].pageNumbers).toContain(cuePage);
		for (const page of result.pages) {
			for (const fragment of page.fragments) {
				expect(fragment.startLine + fragment.lineCount).toBeLessThanOrEqual(
					US_LETTER_LAYOUT.linesPerPage
				);
			}
		}
	});

	it('does not strand a scene heading at the bottom of a page', () => {
		const longAction = Array.from(
			{ length: 52 },
			() => '12345678901234567890123456789012345678901234567890123456789'
		).join('\n');
		const document = createScriptDocument({
			elements: [
				createAction({ id: 'long', position: 0, text: longAction }),
				createSceneHeading({ id: 'scene', position: 1, text: 'EXT. STREET - NIGHT' }),
				createAction({ id: 'following', position: 2, text: 'Rain falls.' })
			]
		});
		const result = paginateDocument(document);
		expect(result.elementPlacements.scene.pageNumbers[0]).toBe(
			result.elementPlacements.following.pageNumbers[0]
		);
	});

	it('splits oversized action and long tokens without clipping a page', () => {
		const text = `${'X'.repeat(150)}\n${Array.from({ length: 130 }, () => 'A full action line.').join('\n')}`;
		const document = createScriptDocument({
			elements: [createAction({ id: 'long-action', position: 0, text })]
		});
		const result = paginateDocument(document);
		expect(result.pageCount).toBeGreaterThan(1);
		expect(result.elementPlacements['long-action'].pageNumbers.length).toBeGreaterThan(1);
		for (const page of result.pages) {
			for (const fragment of page.fragments) {
				expect(fragment.startLine + fragment.lineCount).toBeLessThanOrEqual(
					US_LETTER_LAYOUT.linesPerPage
				);
				expect(fragment.lines.every((line) => [...line].length <= 60)).toBe(true);
			}
		}
	});

	it('wraps full-width Unicode glyphs by screenplay columns instead of code-point count', () => {
		const text = 'æ¼¢'.repeat(70);
		const document = createScriptDocument({
			elements: [createAction({ id: 'cjk-action', position: 0, text })]
		});
		const fragments = paginateDocument(document).pages[0].fragments;
		const lines = fragments.flatMap((fragment) => fragment.lines);

		expect(lines.length).toBeGreaterThan(1);
		expect(lines.every((line) => screenplayTextColumns(line) <= 60)).toBe(true);
		expect(lines.join('')).toBe(text);
	});
});
