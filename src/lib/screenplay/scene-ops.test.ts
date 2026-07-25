import { describe, expect, it } from 'vitest';
import {
	createAction,
	createActBreak,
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
import {
	addSceneAfter,
	addSceneBefore,
	continueScene,
	deleteScene,
	deriveSceneRanges,
	deriveScreenplayPreamble,
	duplicateScene,
	insertSceneDraft,
	moveScene,
	reorderScene,
	reorderScenes,
	restoreDeletedScene,
	sceneFingerprint,
	splitSceneAtElement
} from './scene-ops';
import { scriptDocumentSchema } from './schemas';
import type { ScreenplayElement, ScriptDocument } from './types';

const TS = '2026-07-20T00:00:00.000Z';
const TS_NEXT = '2026-07-20T00:01:00.000Z';

function fixture(): ScriptDocument {
	return createScriptDocument({
		id: 'document',
		projectId: 'project',
		createdAt: TS,
		updatedAt: TS,
		elements: [
			createTitlePageField({
				id: 'title',
				position: 0,
				text: 'Range Test',
				createdAt: TS,
				metadata: { field: 'title' }
			}),
			createAction({
				id: 'opening-material',
				position: 1,
				text: 'Unscened opening material.',
				createdAt: TS
			}),
			// Legacy templates shipped headings and bodies with null scene links.
			createSceneHeading({
				id: 'heading-1',
				position: 2,
				sceneId: null,
				text: 'INT. KITCHEN - DAY',
				createdAt: TS,
				metadata: {
					interiorExterior: 'INT.',
					location: 'KITCHEN',
					timeOfDay: 'DAY',
					summary: 'Maya decides to leave.',
					cardStatus: 'draft'
				}
			}),
			createAction({
				id: 'action-1',
				position: 3,
				sceneId: null,
				text: 'A kettle screams.',
				createdAt: TS
			}),
			createCharacterCue({
				id: 'cue-1',
				position: 4,
				sceneId: null,
				characterId: 'character-1',
				text: 'MAYA',
				createdAt: TS,
				metadata: { name: 'MAYA' }
			}),
			createParenthetical({
				id: 'parenthetical-1',
				position: 5,
				sceneId: null,
				characterId: 'character-1',
				text: 'quietly',
				createdAt: TS
			}),
			createDialogue({
				id: 'dialogue-1',
				position: 6,
				sceneId: null,
				characterId: 'character-1',
				text: 'I have to go.',
				createdAt: TS,
				metadata: { dualDialogueGroupId: 'dual-1', continuation: true }
			}),
			createDialogue({
				id: 'dialogue-2',
				position: 7,
				sceneId: null,
				characterId: 'character-1',
				text: 'Right now.',
				createdAt: TS,
				metadata: { dualDialogueGroupId: 'dual-1', continuation: false }
			}),
			createNote({
				id: 'note-1',
				position: 8,
				sceneId: null,
				text: 'Use the red kettle.',
				createdAt: TS,
				metadata: { noteKind: 'production' }
			}),
			createSceneHeading({
				id: 'heading-2',
				position: 9,
				sceneId: 'scene-2',
				text: 'EXT. STREET - NIGHT',
				createdAt: TS,
				metadata: {
					interiorExterior: 'EXT.',
					location: 'STREET',
					timeOfDay: 'NIGHT',
					cardStatus: 'complete'
				}
			}),
			createAction({
				id: 'action-2',
				position: 10,
				sceneId: 'scene-2',
				text: 'Rain takes the block.',
				createdAt: TS
			})
		]
	});
}

function sequence(prefix: string): () => string {
	let value = 0;
	return () => `${prefix}-${++value}`;
}

function draftBodyFixture(): ScreenplayElement[] {
	return [
		createSceneHeading({
			id: 'draft-heading',
			position: 0,
			sceneId: 'draft-scene',
			text: 'INT. KITCHEN - DAY'
		}),
		createAction({
			id: 'draft-action',
			position: 1,
			sceneId: 'draft-scene',
			text: 'Maya kills the flame and pockets the key.'
		}),
		createCharacterCue({
			id: 'draft-cue',
			position: 2,
			sceneId: 'draft-scene',
			characterId: 'draft-character',
			text: 'MAYA',
			metadata: { name: 'MAYA' }
		}),
		createParenthetical({
			id: 'draft-parenthetical',
			position: 3,
			sceneId: 'draft-scene',
			characterId: 'draft-character',
			text: 'to herself'
		}),
		createDialogue({
			id: 'draft-dialogue-1',
			position: 4,
			sceneId: 'draft-scene',
			characterId: 'draft-character',
			text: 'Not this time.',
			metadata: { dualDialogueGroupId: 'draft-dual' }
		}),
		createDialogue({
			id: 'draft-dialogue-2',
			position: 5,
			sceneId: 'draft-scene',
			characterId: 'draft-character',
			text: 'I choose the door.',
			metadata: { dualDialogueGroupId: 'draft-dual' }
		}),
		createTransition({
			id: 'draft-transition',
			position: 6,
			sceneId: 'draft-scene',
			text: 'CUT TO:'
		}),
		createShot({
			id: 'draft-shot',
			position: 7,
			sceneId: 'draft-scene',
			text: 'CLOSE ON THE KEY'
		}),
		createNote({
			id: 'draft-note',
			position: 8,
			sceneId: 'draft-scene',
			text: 'INTERNAL_WARNING_SENTINEL'
		}),
		createActBreak({
			id: 'draft-act',
			position: 9,
			sceneId: 'draft-scene',
			text: 'ACT TWO'
		}),
		createPageBreak({
			id: 'draft-page-break',
			position: 10,
			sceneId: 'draft-scene'
		}),
		createTitlePageField({
			id: 'draft-title',
			position: 11,
			text: 'Draft title',
			metadata: { field: 'title' }
		})
	];
}

function contentWithoutPlacement(
	element: ScreenplayElement
): Omit<ScreenplayElement, 'position' | 'sceneId'> {
	const { position, sceneId, ...content } = element;
	void position;
	void sceneId;
	return content;
}

function headingIds(document: ScriptDocument): string[] {
	return deriveSceneRanges(document).map((scene) => scene.headingElementId);
}

describe('scene boundary derivation', () => {
	it('finds contiguous scenes without relying on populated scene ids', () => {
		const document = fixture();
		const ranges = deriveSceneRanges(document);
		expect(ranges.map((scene) => scene.id)).toEqual(['heading-1', 'scene-2']);
		expect(ranges[0].elements.map((element) => element.id)).toEqual([
			'heading-1',
			'action-1',
			'cue-1',
			'parenthetical-1',
			'dialogue-1',
			'dialogue-2',
			'note-1'
		]);
		expect(deriveScreenplayPreamble(document).map((element) => element.id)).toEqual([
			'title',
			'opening-material'
		]);
	});
});

describe('scene creation and ordering', () => {
	it('adds scenes before and after targets while preserving pre-heading material', () => {
		const original = fixture();
		const before = addSceneBefore(original, 'heading-1', {
			headingText: 'EXT. GARDEN - DAWN',
			timestamp: TS_NEXT,
			idFactory: sequence('before')
		});
		const after = addSceneAfter(before.document, 'scene-2', {
			headingText: 'INT. CAR - CONTINUOUS',
			timestamp: TS_NEXT,
			idFactory: sequence('after')
		});

		expect(deriveScreenplayPreamble(after.document).map((element) => element.id)).toEqual([
			'title',
			'opening-material'
		]);
		expect(headingIds(after.document)).toEqual([
			before.headingElementId,
			'heading-1',
			'heading-2',
			after.headingElementId
		]);
		const addedHeading = after.document.elements.find(
			(element) => element.id === after.headingElementId
		);
		expect(addedHeading).toMatchObject({
			type: 'scene_heading',
			text: 'INT. CAR - CONTINUOUS',
			metadata: { cardStatus: 'idea', location: 'CAR', timeOfDay: 'CONTINUOUS' }
		});
		expect(scriptDocumentSchema.safeParse(after.document).success).toBe(true);
		expect(headingIds(original)).toEqual(['heading-1', 'heading-2']);
	});

	it('reorders complete ranges and supports relative and index moves', () => {
		const original = fixture();
		const reordered = reorderScenes(original, ['scene-2', 'heading-1'], {
			timestamp: TS_NEXT
		});
		expect(headingIds(reordered)).toEqual(['heading-2', 'heading-1']);
		expect(deriveScreenplayPreamble(reordered).map((element) => element.id)).toEqual([
			'title',
			'opening-material'
		]);
		expect(deriveSceneRanges(reordered)[0].elements.map((element) => element.id)).toEqual([
			'heading-2',
			'action-2'
		]);

		const relative = reorderScene(reordered, 'heading-1', 'heading-2', 'before', {
			timestamp: TS_NEXT
		});
		expect(headingIds(relative)).toEqual(['heading-1', 'heading-2']);
		const indexed = moveScene(relative, 'heading-1', 1, { timestamp: TS_NEXT });
		expect(headingIds(indexed)).toEqual(['heading-2', 'heading-1']);
		expect(headingIds(original)).toEqual(['heading-1', 'heading-2']);
	});
});

describe('explicit scene draft insertion', () => {
	it('fingerprints only the selected scene and detects target changes', () => {
		const original = fixture();
		const fingerprint = sceneFingerprint(original, 'heading-1');

		expect(fingerprint).toMatch(/^scene-v1:[0-9a-f]{16}$/);
		expect(sceneFingerprint(structuredClone(original), 'heading-1')).toBe(fingerprint);

		const unrelatedChange: ScriptDocument = {
			...original,
			elements: original.elements.map((element) =>
				element.id === 'action-2' ? { ...element, text: 'The rain stops.' } : element
			)
		};
		expect(sceneFingerprint(unrelatedChange, 'heading-1')).toBe(fingerprint);

		const targetChange: ScriptDocument = {
			...original,
			elements: original.elements.map((element) =>
				element.id === 'action-1' ? { ...element, text: 'The kettle falls silent.' } : element
			)
		};
		expect(sceneFingerprint(targetChange, 'heading-1')).not.toBe(fingerprint);
		expect(() => sceneFingerprint(original, 'missing-scene')).toThrow(
			'The screenplay scene could not be found.'
		);
	});

	it('appends approved body blocks before trailing notes with fresh linked identities', () => {
		const original = fixture();
		const originalCopy = structuredClone(original);
		const body = draftBodyFixture();
		const collisions = [
			'action-1',
			'draft-action',
			'character-1',
			'draft-character',
			'dual-1',
			'draft-dual'
		];
		let freshId = 0;
		const idFactory = () => collisions.shift() ?? `inserted-${++freshId}`;
		const expectedFingerprint = sceneFingerprint(original, 'heading-1');

		const result = insertSceneDraft(original, 'heading-1', body, {
			expectedRevision: original.revision,
			expectedFingerprint,
			timestamp: TS_NEXT,
			idFactory
		});

		expect(original).toEqual(originalCopy);
		expect(result.sceneId).toBe('heading-1');
		expect(result.document.revision).toBe(original.revision + 1);
		expect(result.document.updatedAt).toBe(TS_NEXT);
		expect(sceneFingerprint(result.document, 'heading-1')).not.toBe(expectedFingerprint);
		expect(scriptDocumentSchema.safeParse(result.document).success).toBe(true);
		expect(headingIds(result.document)).toEqual(['heading-1', 'heading-2']);

		const originalIds = new Set(original.elements.map((element) => element.id));
		expect(
			result.document.elements
				.filter((element) => originalIds.has(element.id))
				.map((element) => element.id)
		).toEqual(original.elements.map((element) => element.id));
		for (const originalElement of original.elements) {
			const retained = result.document.elements.find(
				(element) => element.id === originalElement.id
			);
			expect(retained).toBeDefined();
			if (retained) {
				expect(contentWithoutPlacement(retained)).toEqual(contentWithoutPlacement(originalElement));
			}
		}

		const target = deriveSceneRanges(result.document)[0];
		expect(target.elements[0]).toMatchObject({
			id: 'heading-1',
			text: 'INT. KITCHEN - DAY',
			metadata: {
				summary: 'Maya decides to leave.',
				cardStatus: 'draft'
			}
		});
		expect(target.elements.at(-1)?.id).toBe('note-1');
		expect(target.elements.map((element) => element.id)).toEqual([
			'heading-1',
			'action-1',
			'cue-1',
			'parenthetical-1',
			'dialogue-1',
			'dialogue-2',
			...result.insertedElementIds,
			'note-1'
		]);

		const inserted = result.insertedElementIds.map((id) =>
			result.document.elements.find((element) => element.id === id)
		);
		expect(inserted.every((element) => element !== undefined)).toBe(true);
		expect(inserted.map((element) => element?.type)).toEqual([
			'action',
			'character',
			'parenthetical',
			'dialogue',
			'dialogue',
			'transition'
		]);
		expect(inserted.map((element) => element?.text)).toEqual([
			'Maya kills the flame and pockets the key.',
			'MAYA',
			'to herself',
			'Not this time.',
			'I choose the door.',
			'CUT TO:'
		]);
		expect(inserted.every((element) => element?.sceneId === 'heading-1')).toBe(true);
		expect(
			inserted.every(
				(element) =>
					element?.createdAt === TS_NEXT &&
					element.updatedAt === TS_NEXT &&
					element.revision === 1 &&
					element.hidden === false &&
					element.archived === false
			)
		).toBe(true);

		const reservedIdentities = new Set<string>();
		for (const element of [...original.elements, ...body]) {
			reservedIdentities.add(element.id);
			if (element.sceneId) reservedIdentities.add(element.sceneId);
			if (element.characterId) reservedIdentities.add(element.characterId);
			if (element.type === 'dialogue' && element.metadata.dualDialogueGroupId) {
				reservedIdentities.add(element.metadata.dualDialogueGroupId);
			}
		}
		expect(result.insertedElementIds.every((id) => !reservedIdentities.has(id))).toBe(true);

		const insertedCue = inserted.find((element) => element?.type === 'character');
		const insertedSpeech = inserted.filter(
			(element) => element?.type === 'dialogue' || element?.type === 'parenthetical'
		);
		expect(insertedCue?.characterId).not.toBeNull();
		expect(insertedCue?.characterId).not.toBe('draft-character');
		expect(
			insertedSpeech.every((element) => element?.characterId === insertedCue?.characterId)
		).toBe(true);
		const insertedDialogue = inserted.filter(
			(element): element is Extract<ScreenplayElement, { type: 'dialogue' }> =>
				element?.type === 'dialogue'
		);
		expect(insertedDialogue).toHaveLength(2);
		expect(insertedDialogue[0].metadata.dualDialogueGroupId).toBe(
			insertedDialogue[1].metadata.dualDialogueGroupId
		);
		expect(insertedDialogue[0].metadata.dualDialogueGroupId).not.toBe('draft-dual');
		expect(
			result.document.elements.some((element) => element.text.includes('INTERNAL_WARNING'))
		).toBe(false);
	});

	it('rejects stale previews, empty filtered bodies, and duplicate draft identities', () => {
		const original = fixture();
		const body = [createAction({ id: 'draft-action-only', text: 'A valid new beat.' })];
		const fingerprint = sceneFingerprint(original, 'heading-1');

		expect(() =>
			insertSceneDraft(original, 'heading-1', body, {
				expectedRevision: original.revision + 1,
				expectedFingerprint: fingerprint
			})
		).toThrow('The screenplay changed after this scene draft was prepared.');

		const changedTarget: ScriptDocument = {
			...original,
			elements: original.elements.map((element) =>
				element.id === 'action-1'
					? { ...element, text: 'Changed without a revision bump.' }
					: element
			)
		};
		expect(() =>
			insertSceneDraft(changedTarget, 'heading-1', body, {
				expectedRevision: changedTarget.revision,
				expectedFingerprint: fingerprint
			})
		).toThrow('The scene changed after this draft was prepared.');

		expect(() =>
			insertSceneDraft(
				original,
				'heading-1',
				[
					createSceneHeading({ id: 'filtered-heading' }),
					createShot({ id: 'filtered-shot', text: 'ANGLE ON THE DOOR' }),
					createNote({ id: 'filtered-note', text: 'Private warning' })
				],
				{ expectedRevision: original.revision }
			)
		).toThrow('The scene draft does not contain insertable screenplay body content.');

		expect(() =>
			insertSceneDraft(
				original,
				'heading-1',
				[
					createAction({ id: 'duplicate-draft-id', text: 'First.' }),
					createAction({ id: 'duplicate-draft-id', text: 'Second.' })
				],
				{ expectedRevision: original.revision }
			)
		).toThrow('The scene draft contains duplicate screenplay identities.');
		expect(original).toEqual(fixture());
	});
});

describe('scene duplication and recovery', () => {
	it('duplicates a full scene with remapped element, scene, character, and dual-dialogue ids', () => {
		const original = fixture();
		const result = duplicateScene(original, 'heading-1', {
			timestamp: TS_NEXT,
			idFactory: sequence('copy')
		});
		const source = deriveSceneRanges(result.document)[0];
		const copy = deriveSceneRanges(result.document)[1];
		expect(copy.id).toBe(result.sceneId);
		expect(copy.elements.map((element) => element.text)).toEqual(
			source.elements.map((element) => element.text)
		);
		expect(copy.elements.map((element) => element.id)).not.toEqual(
			source.elements.map((element) => element.id)
		);
		expect(new Set(copy.elements.map((element) => element.sceneId))).toEqual(
			new Set([result.sceneId])
		);

		const copiedCue = copy.elements.find((element) => element.type === 'character');
		const copiedSpeech = copy.elements.filter(
			(element) => element.type === 'dialogue' || element.type === 'parenthetical'
		);
		expect(copiedCue?.characterId).not.toBe('character-1');
		expect(copiedSpeech.every((element) => element.characterId === copiedCue?.characterId)).toBe(
			true
		);
		const copiedDialogue = copy.elements.filter((element) => element.type === 'dialogue');
		expect(copiedDialogue[0].metadata.dualDialogueGroupId).not.toBe('dual-1');
		expect(copiedDialogue[0].metadata.dualDialogueGroupId).toBe(
			copiedDialogue[1].metadata.dualDialogueGroupId
		);
		const copiedHeading = copy.elements[0];
		expect(copiedHeading.type).toBe('scene_heading');
		if (copiedHeading.type === 'scene_heading') {
			expect(copiedHeading.metadata.summary).toBe('Maya decides to leave.');
			expect(copiedHeading.metadata.cardStatus).toBe('draft');
		}
		expect(scriptDocumentSchema.safeParse(result.document).success).toBe(true);
		expect(deriveSceneRanges(original)).toHaveLength(2);
	});

	it('deletes and restores the exact scene near its original neighbours', () => {
		const original = fixture();
		const deleted = deleteScene(original, 'heading-1', { timestamp: TS_NEXT });
		expect(headingIds(deleted.document)).toEqual(['heading-2']);
		expect(deleted.tombstone.elements.map((element) => element.id)).toContain('dialogue-1');
		expect(deriveScreenplayPreamble(deleted.document).map((element) => element.id)).toEqual([
			'title',
			'opening-material'
		]);

		const restored = restoreDeletedScene(deleted.document, deleted.tombstone, {
			timestamp: TS_NEXT
		});
		expect(headingIds(restored.document)).toEqual(['heading-1', 'heading-2']);
		expect(deriveSceneRanges(restored.document)[0].elements.map((element) => element.id)).toEqual(
			deleted.tombstone.elements.map((element) => element.id)
		);
		expect(scriptDocumentSchema.safeParse(restored.document).success).toBe(true);
		expect(headingIds(original)).toEqual(['heading-1', 'heading-2']);
	});
});

describe('extra cards and explicit splitting', () => {
	it('continues one scene, then splits only when explicitly requested', () => {
		const original = fixture();
		const continued = continueScene(original, 'heading-1', {
			actionText: 'The second visual card begins here.',
			timestamp: TS_NEXT,
			idFactory: sequence('continuation')
		});
		expect(deriveSceneRanges(continued.document)).toHaveLength(2);
		const continuedRange = deriveSceneRanges(continued.document)[0];
		expect(continuedRange.elements.at(-1)?.id).toBe(continued.startElementId);
		expect(continuedRange.elements.at(-1)?.sceneId).toBe(continuedRange.id);

		const split = splitSceneAtElement(
			continued.document,
			continued.sceneId,
			continued.startElementId,
			{
				headingText: 'EXT. BUS DEPOT - DAWN',
				timestamp: TS_NEXT,
				idFactory: sequence('split')
			}
		);
		const ranges = deriveSceneRanges(split.document);
		expect(ranges).toHaveLength(3);
		expect(headingIds(split.document)).toEqual(['heading-1', split.headingElementId, 'heading-2']);
		expect(ranges[0].elements.some((element) => element.id === continued.startElementId)).toBe(
			false
		);
		expect(ranges[1].elements[1].id).toBe(continued.startElementId);
		expect(ranges[1].elements[0]).toMatchObject({
			type: 'scene_heading',
			text: 'EXT. BUS DEPOT - DAWN'
		});
		expect(scriptDocumentSchema.safeParse(split.document).success).toBe(true);
		expect(deriveSceneRanges(original)).toHaveLength(2);
	});
});
