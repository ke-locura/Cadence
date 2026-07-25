import { describe, expect, it } from 'vitest';
import {
	characterSchema,
	locationSchema,
	sceneSchema,
	screenplayElementSchema,
	scriptDocumentSchema
} from './schemas';
import {
	createAction,
	createCharacterCue,
	createSceneHeading,
	createScriptDocument
} from './factories';
import { dualDialogueDocument, emptyDocument, rtlDocument, shortScreenplay } from './fixtures';

const TS = '2026-01-01T00:00:00.000Z';

describe('scriptDocumentSchema', () => {
	it('accepts the valid fixture documents', () => {
		for (const doc of [emptyDocument, shortScreenplay, dualDialogueDocument, rtlDocument]) {
			expect(scriptDocumentSchema.safeParse(doc).success).toBe(true);
		}
	});

	it('validates an RTL document', () => {
		const result = scriptDocumentSchema.safeParse(rtlDocument);
		expect(result.success).toBe(true);
		expect(rtlDocument.direction).toBe('rtl');
	});

	it('rejects duplicate element ids', () => {
		const doc = createScriptDocument({
			elements: [
				createAction({ id: 'dup', position: 0, createdAt: TS }),
				createAction({ id: 'dup', position: 1, createdAt: TS })
			]
		});
		expect(scriptDocumentSchema.safeParse(doc).success).toBe(false);
	});

	it('rejects duplicate element positions', () => {
		const doc = createScriptDocument({
			elements: [
				createAction({ id: 'a', position: 0, createdAt: TS }),
				createAction({ id: 'b', position: 0, createdAt: TS })
			]
		});
		expect(scriptDocumentSchema.safeParse(doc).success).toBe(false);
	});

	it('rejects references to scenes that are not present', () => {
		const doc = createScriptDocument({
			elements: [
				createSceneHeading({ id: 'h', position: 0, sceneId: 'scene-1', createdAt: TS }),
				createAction({ id: 'a', position: 1, sceneId: 'scene-missing', createdAt: TS })
			]
		});
		expect(scriptDocumentSchema.safeParse(doc).success).toBe(false);
	});

	it('defaults scene-card status for documents saved before card writing existed', () => {
		const legacy = createScriptDocument({
			elements: [createSceneHeading({ id: 'legacy-heading', position: 0, createdAt: TS })]
		}) as unknown as {
			elements: Array<{ metadata: { cardStatus?: string } }>;
		};
		delete legacy.elements[0].metadata.cardStatus;

		const parsed = scriptDocumentSchema.parse(legacy);
		const heading = parsed.elements[0];
		expect(heading.type).toBe('scene_heading');
		if (heading.type === 'scene_heading') expect(heading.metadata.cardStatus).toBe('idea');
	});

	it('defaults outline drafting fields and document drafting settings for older documents', () => {
		const legacy = createScriptDocument({
			elements: [createSceneHeading({ id: 'legacy-outline', position: 0, createdAt: TS })]
		}) as unknown as {
			metadata: { drafting?: unknown };
			elements: Array<{
				metadata: {
					keyTakeaways?: unknown;
					cardNotes?: unknown;
					plannedCharacters?: unknown;
				};
			}>;
		};
		delete legacy.metadata.drafting;
		delete legacy.elements[0].metadata.keyTakeaways;
		delete legacy.elements[0].metadata.cardNotes;
		delete legacy.elements[0].metadata.plannedCharacters;

		const parsed = scriptDocumentSchema.parse(legacy);
		expect(parsed.metadata.drafting).toEqual({ storyContext: '', styleSamples: [] });
		const heading = parsed.elements[0];
		expect(heading.type).toBe('scene_heading');
		if (heading.type === 'scene_heading') {
			expect(heading.metadata).toMatchObject({
				keyTakeaways: [],
				cardNotes: null,
				plannedCharacters: []
			});
		}
	});
});

describe('screenplayElementSchema', () => {
	it('rejects unknown element types', () => {
		const bad = { ...createAction({ id: 'a', position: 0, createdAt: TS }), type: 'invalid_type' };
		expect(screenplayElementSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects missing ids', () => {
		const bad = { ...createAction({ id: 'a', position: 0, createdAt: TS }), id: '' };
		expect(screenplayElementSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects revision zero', () => {
		const bad = createAction({ id: 'a', position: 0, revision: 0, createdAt: TS });
		expect(screenplayElementSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects malformed timestamps', () => {
		const bad = createAction({ id: 'a', position: 0, createdAt: 'not-a-date' });
		expect(screenplayElementSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects empty character names', () => {
		const cue = createCharacterCue({ id: 'a', position: 0, createdAt: TS });
		const bad = { ...cue, metadata: { ...cue.metadata, name: '' } };
		expect(screenplayElementSchema.safeParse(bad).success).toBe(false);
	});

	it('rejects invalid character extensions', () => {
		const cue = createCharacterCue({ id: 'a', position: 0, createdAt: TS });
		const bad = { ...cue, metadata: { ...cue.metadata, extension: 'X.X.' } };
		expect(screenplayElementSchema.safeParse(bad).success).toBe(false);
	});

	it('accepts a supported character extension', () => {
		const cue = createCharacterCue({
			id: 'a',
			position: 0,
			createdAt: TS,
			metadata: { name: 'MAYA', extension: 'V.O.' }
		});
		expect(screenplayElementSchema.safeParse(cue).success).toBe(true);
	});
});

describe('domain schemas', () => {
	it('validates a scene', () => {
		const scene = {
			id: 'scene-1',
			headingElementId: 'el-scene-1',
			number: '1',
			title: 'Cold open',
			location: 'RADIO STATION',
			timeOfDay: 'NIGHT',
			status: 'draft',
			summary: null,
			position: 0,
			createdAt: TS,
			updatedAt: TS
		};
		expect(sceneSchema.safeParse(scene).success).toBe(true);
		expect(sceneSchema.parse(scene)).toMatchObject({
			cardStatus: 'idea',
			keyTakeaways: [],
			cardNotes: null,
			plannedCharacters: []
		});
	});

	it('rejects an empty canonical character name', () => {
		const character = {
			id: 'char-1',
			canonicalName: '',
			aliases: [],
			description: null,
			age: null,
			personalityNotes: null,
			relationships: [],
			firstAppearanceSceneId: null,
			createdAt: TS,
			updatedAt: TS
		};
		expect(characterSchema.safeParse(character).success).toBe(false);
	});

	it('validates a character with aliases and relationships', () => {
		const character = {
			id: 'char-1',
			canonicalName: 'MAYA',
			aliases: ['The Voice'],
			description: null,
			age: '30s',
			personalityNotes: null,
			relationships: [{ characterId: 'char-2', relationship: 'sister' }],
			firstAppearanceSceneId: 'scene-1',
			createdAt: TS,
			updatedAt: TS
		};
		expect(characterSchema.safeParse(character).success).toBe(true);
	});

	it('validates a location', () => {
		const location = {
			id: 'loc-1',
			name: 'RADIO STATION',
			description: null,
			usage: 'interior',
			notes: null,
			createdAt: TS,
			updatedAt: TS
		};
		expect(locationSchema.safeParse(location).success).toBe(true);
	});
});
