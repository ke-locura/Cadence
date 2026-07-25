import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import {
	documentToProseMirror,
	elementsToProseMirror,
	normalizeScreenplayEditorElements,
	proseMirrorToDocument,
	proseMirrorToElements,
	screenplayExtensions
} from './screenplay-extension';
import { isCharacterCue } from './guards';
import { scriptDocumentSchema } from './schemas';
import { shortScreenplay } from './fixtures';
import {
	createActBreak,
	createAction,
	createCharacterCue,
	createDialogue,
	createNote,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createTitlePageField
} from './factories';

describe('documentToProseMirror', () => {
	it('emits one typed block per element, preserving element type', () => {
		const pm = documentToProseMirror(shortScreenplay);
		expect(pm.content).toHaveLength(shortScreenplay.elements.length);
		pm.content?.forEach((block, index) => {
			expect(block.attrs?.elementType).toBe(shortScreenplay.elements[index].type);
		});
	});

	it('always produces at least one block for an empty document', () => {
		const pm = documentToProseMirror(createScriptDocument({ elements: [] }));
		expect(pm.content).toHaveLength(1);
		expect(pm.content?.[0].attrs?.elementType).toBe('action');
	});

	it('maps soft line breaks and editable parenthetical delimiters', () => {
		const document = createScriptDocument({
			elements: [
				createDialogue({ id: 'dialogue', position: 0, text: 'First line\nSecond line' }),
				createParenthetical({ id: 'paren', position: 1, text: 'quietly' })
			]
		});
		const pm = documentToProseMirror(document);
		expect(pm.content?.[0].content?.some((node) => node.type === 'hardBreak')).toBe(true);
		expect(pm.content?.[1].content?.[0].text).toBe('(quietly)');
		const restored = proseMirrorToDocument(pm, document);
		expect(restored.elements[0].text).toBe('First line\nSecond line');
		expect(restored.elements[1].text).toBe('quietly');
	});
});

describe('proseMirrorToDocument', () => {
	it('round-trips element types and ids', () => {
		const pm = documentToProseMirror(shortScreenplay);
		const result = proseMirrorToDocument(pm, shortScreenplay);
		expect(result.elements.map((element) => element.type)).toEqual(
			shortScreenplay.elements.map((element) => element.type)
		);
		expect(result.elements.map((element) => element.id)).toEqual(
			shortScreenplay.elements.map((element) => element.id)
		);
	});

	it('derives a character name and extension from block text', () => {
		const pm: JSONContent = {
			type: 'doc',
			content: [
				{
					type: 'screenplayBlock',
					attrs: { elementType: 'character', elementId: 'x' },
					content: [{ type: 'text', text: 'MAYA (V.O.)' }]
				}
			]
		};
		const result = proseMirrorToDocument(pm, createScriptDocument({ elements: [] }));
		const cue = result.elements.find(isCharacterCue);
		expect(cue?.metadata.name).toBe('MAYA');
		expect(cue?.metadata.extension).toBe('V.O.');
	});

	it('keeps a transient empty character cue valid while the writer is typing', () => {
		const pm: JSONContent = {
			type: 'doc',
			content: [
				{
					type: 'screenplayBlock',
					attrs: { elementType: 'character', elementId: 'empty-character' }
				}
			]
		};
		const result = proseMirrorToDocument(pm, createScriptDocument({ elements: [] }));
		const cue = result.elements.find(isCharacterCue);
		expect(cue?.metadata).toEqual({ name: 'CHARACTER', extension: null });
		expect(scriptDocumentSchema.safeParse(result).success).toBe(true);
	});

	it('honours a block whose type changed in the editor', () => {
		const pm: JSONContent = {
			type: 'doc',
			content: [
				{
					type: 'screenplayBlock',
					attrs: { elementType: 'transition', elementId: 'y' },
					content: [{ type: 'text', text: 'cut to' }]
				}
			]
		};
		const result = proseMirrorToDocument(pm, createScriptDocument({ elements: [] }));
		expect(result.elements[0].type).toBe('transition');
		expect(result.elements[0].text).toBe('CUT TO');
	});

	it('preserves metadata for every unchanged metadata-bearing element type', () => {
		const document = createScriptDocument({
			elements: [
				createTitlePageField({
					id: 'title',
					position: 0,
					text: 'Contact details',
					metadata: { field: 'custom', label: 'Private contact' }
				}),
				createActBreak({
					id: 'act',
					position: 1,
					text: 'ACT TWO',
					metadata: { actNumber: 2, label: 'ACT TWO' }
				}),
				createSceneHeading({
					id: 'heading',
					position: 2,
					sceneId: 'scene',
					text: 'EXT. ROOFTOP - NIGHT',
					metadata: {
						interiorExterior: 'EXT.',
						// Deliberately differs from the display text: unchanged round-trips must
						// preserve canonical metadata instead of reparsing it away.
						location: 'ROOFTOP SET',
						timeOfDay: 'NIGHT',
						sceneNumber: '12A',
						sceneNumberLocked: true,
						summary: 'Maya makes her choice.',
						keyTakeaways: ['She refuses to name what she wants.'],
						cardNotes: 'Hold the silence.',
						plannedCharacters: ['MAYA'],
						status: 'complete',
						cardStatus: 'revised'
					}
				}),
				createCharacterCue({
					id: 'cue',
					position: 3,
					sceneId: 'scene',
					characterId: 'character',
					text: 'MAYA (V.O.)',
					metadata: { name: 'MAYA', extension: 'V.O.' }
				}),
				createDialogue({
					id: 'dialogue',
					position: 4,
					sceneId: 'scene',
					characterId: 'character',
					text: 'There is no way back.',
					metadata: { dualDialogueGroupId: 'dual-group', continuation: true }
				}),
				createNote({
					id: 'note',
					position: 5,
					sceneId: 'scene',
					text: 'Practical rain.',
					metadata: { noteKind: 'production' }
				}),
				createPageBreak({
					id: 'break',
					position: 6,
					sceneId: 'scene',
					metadata: { manual: false }
				})
			]
		});

		const restored = proseMirrorToDocument(documentToProseMirror(document), document);
		for (const source of document.elements) {
			if (!('metadata' in source)) continue;
			const result = restored.elements.find((element) => element.id === source.id);
			expect(result && 'metadata' in result ? result.metadata : null).toEqual(source.metadata);
		}
	});

	it('preserves outline metadata when a scene slugline is edited', () => {
		const document = createScriptDocument({
			elements: [
				createSceneHeading({
					id: 'heading',
					position: 0,
					sceneId: 'scene',
					text: 'INT. ROOM - DAY',
					metadata: {
						summary: 'Maya finds the letter.',
						keyTakeaways: ['She understands who sent it.'],
						cardNotes: 'No dialogue.',
						plannedCharacters: ['MAYA'],
						cardStatus: 'complete'
					}
				})
			]
		});
		const pm = documentToProseMirror(document);
		if (pm.content?.[0]) {
			pm.content[0].content = [{ type: 'text', text: 'EXT. ROOFTOP - NIGHT' }];
		}

		const restored = proseMirrorToDocument(pm, document);
		const heading = restored.elements[0];
		expect(heading.type).toBe('scene_heading');
		if (heading.type === 'scene_heading') {
			expect(heading.metadata).toMatchObject({
				summary: 'Maya finds the letter.',
				keyTakeaways: ['She understands who sent it.'],
				cardNotes: 'No dialogue.',
				plannedCharacters: ['MAYA'],
				cardStatus: 'complete'
			});
		}
	});

	it('converts a scoped element projection without dropping its external links', () => {
		const scoped = [
			createDialogue({
				id: 'dialogue',
				position: 20,
				sceneId: 'scene-outside-scope',
				characterId: 'cue-outside-scope',
				text: 'Still connected.',
				metadata: { dualDialogueGroupId: 'dual', continuation: true }
			})
		];
		const converted = proseMirrorToElements(elementsToProseMirror(scoped), scoped);
		expect(converted[0]).toMatchObject({
			sceneId: 'scene-outside-scope',
			characterId: 'cue-outside-scope',
			metadata: { dualDialogueGroupId: 'dual', continuation: true }
		});

		const full = normalizeScreenplayEditorElements([
			createSceneHeading({ id: 'heading', position: 0, sceneId: 'scene-outside-scope' }),
			createCharacterCue({
				id: 'cue-outside-scope',
				position: 1,
				sceneId: 'scene-outside-scope',
				characterId: 'cue-outside-scope',
				metadata: { name: 'MAYA' }
			}),
			...converted,
			createAction({ id: 'new-action', position: 3 })
		]);
		expect(full.at(-1)?.sceneId).toBe('scene-outside-scope');
		expect(full[2].characterId).toBe('cue-outside-scope');
	});
});

describe('screenplay editor commands', () => {
	it('converts an empty block or inserts after a populated block with the expected caret seed', () => {
		const empty = new Editor({
			element: null,
			extensions: screenplayExtensions,
			content: {
				type: 'doc',
				content: [
					{
						type: 'screenplayBlock',
						attrs: { elementType: 'action', elementId: 'empty' }
					}
				]
			}
		});
		const populated = new Editor({
			element: null,
			extensions: screenplayExtensions,
			content: {
				type: 'doc',
				content: [
					{
						type: 'screenplayBlock',
						attrs: { elementType: 'action', elementId: 'populated' },
						content: [{ type: 'text', text: 'A door opens.' }]
					}
				]
			}
		});

		try {
			expect(empty.commands.applyScreenplayElement('character')).toBe(true);
			expect(empty.getJSON().content).toHaveLength(1);
			expect(empty.getJSON().content?.[0].attrs?.elementType).toBe('character');

			expect(populated.commands.applyScreenplayElement('parenthetical')).toBe(true);
			expect(populated.getJSON().content).toHaveLength(2);
			expect(populated.getJSON().content?.[1]).toMatchObject({
				type: 'screenplayBlock',
				attrs: { elementType: 'parenthetical' },
				content: [{ type: 'text', text: '()' }]
			});
			expect(populated.state.selection.$from.parentOffset).toBe(1);
		} finally {
			empty.destroy();
			populated.destroy();
		}
	});
});
