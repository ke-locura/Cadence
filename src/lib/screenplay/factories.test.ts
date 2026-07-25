import { describe, expect, it } from 'vitest';
import { screenplayElementSchema, scriptDocumentSchema } from './schemas';
import {
	createActBreak,
	createAction,
	createBaseElement,
	createCharacterCue,
	createDialogue,
	createNote,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createShot,
	createTitlePageField,
	createTransition
} from './factories';

const TS = '2026-01-01T00:00:00.000Z';

describe('element factories', () => {
	const builders = [
		createSceneHeading,
		createAction,
		createCharacterCue,
		createDialogue,
		createParenthetical,
		createTransition,
		createShot,
		createNote,
		createActBreak,
		createPageBreak,
		createTitlePageField
	];

	it('each factory produces a valid screenplay element', () => {
		for (const build of builders) {
			const element = build({ createdAt: TS });
			const result = screenplayElementSchema.safeParse(element);
			expect(result.success).toBe(true);
		}
	});

	it('applies deterministic id and timestamp overrides', () => {
		const element = createAction({ id: 'fixed-id', position: 3, createdAt: TS });
		expect(element.id).toBe('fixed-id');
		expect(element.position).toBe(3);
		expect(element.createdAt).toBe(TS);
		expect(element.updatedAt).toBe(TS);
		expect(element.revision).toBe(1);
	});

	it('generates unique ids by default', () => {
		const a = createAction();
		const b = createAction();
		expect(a.id).not.toBe(b.id);
	});

	it('gives parentheticals a non-null character reference', () => {
		const paren = createParenthetical({ createdAt: TS });
		expect(paren.characterId).not.toBeNull();
		expect(paren.characterId.length).toBeGreaterThan(0);
	});

	it('keeps the canonical character name and extension separate', () => {
		const cue = createCharacterCue({
			metadata: { name: 'MAYA', extension: 'V.O.' },
			createdAt: TS
		});
		expect(cue.metadata.name).toBe('MAYA');
		expect(cue.metadata.extension).toBe('V.O.');
	});

	it('createBaseElement carries the requested type', () => {
		const base = createBaseElement('action', { createdAt: TS });
		expect(base.type).toBe('action');
	});
});

describe('createScriptDocument', () => {
	it('produces a document that passes validation', () => {
		const doc = createScriptDocument({
			createdAt: TS,
			elements: [createAction({ id: 'a', position: 0, createdAt: TS })]
		});
		expect(scriptDocumentSchema.safeParse(doc).success).toBe(true);
	});

	it('starts new scene headings in the Idea card workflow state', () => {
		expect(createSceneHeading().metadata.cardStatus).toBe('idea');
	});

	it('defaults to an empty ltr document', () => {
		const doc = createScriptDocument({ createdAt: TS });
		expect(doc.elements).toHaveLength(0);
		expect(doc.direction).toBe('ltr');
		expect(doc.language).toBe('en');
	});
});
