import { describe, expect, it } from 'vitest';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createTitlePageField,
	importPlainTextDocument,
	serializeToPlainText
} from './index';

describe('plain-text interchange', () => {
	it('exports a readable screenplay with title metadata, extensions, and Unicode', () => {
		const document = createScriptDocument({
			title: 'Moonlight',
			elements: [
				createTitlePageField({
					position: 0,
					text: 'Moonlight',
					metadata: { field: 'title' }
				}),
				createSceneHeading({ position: 1, text: 'int. café - night' }),
				createAction({ position: 2, text: '雨 falls outside.' }),
				createCharacterCue({
					position: 3,
					text: 'MAYA (V.O.)',
					metadata: { name: 'MAYA', extension: 'V.O.' }
				}),
				createParenthetical({ position: 4, text: '(quietly)' }),
				createDialogue({ position: 5, text: 'We made it.' })
			]
		});
		const text = serializeToPlainText(document);
		expect(text).toContain('Title: Moonlight');
		expect(text).toContain('INT. CAFÉ - NIGHT');
		expect(text).toContain('雨 falls outside.');
		expect(text).toContain('MAYA (V.O.)');
		expect(text).toContain('(quietly)');
		expect(text).toContain('We made it.');
		expect(text.endsWith('\n')).toBe(true);
	});

	it('imports each plain-text paragraph explicitly as Action and preserves internal lines', () => {
		const result = importPlainTextDocument(
			'First paragraph.\r\nStill first.\r\n\r\n第二段。\r\n\r\nThird paragraph.',
			{ id: 'plain-doc', projectId: 'plain-project', title: 'Imported Notes' }
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.id).toBe('plain-doc');
		expect(result.document.projectId).toBe('plain-project');
		expect(result.document.title).toBe('Imported Notes');
		expect(result.document.elements.map((element) => element.type)).toEqual([
			'action',
			'action',
			'action'
		]);
		expect(result.document.elements.map((element) => element.text)).toEqual([
			'First paragraph.\nStill first.',
			'第二段。',
			'Third paragraph.'
		]);
	});

	it('rejects empty plain-text input', () => {
		expect(importPlainTextDocument(' \r\n\t ')).toEqual({
			ok: false,
			error: 'The plain-text file is empty.'
		});
	});
});
