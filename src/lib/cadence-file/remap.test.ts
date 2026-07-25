import { describe, expect, it } from 'vitest';
import { buildCadenceArchive, readCadenceArchive } from './archive';
import { CadenceFileError } from './errors';
import { remapCadenceBundleAsCopy } from './remap';
import { createCadenceTestBundle, TEST_TIMESTAMP } from './test-utils';

describe('Cadence Import-as-Copy remapping', () => {
	it('globally remaps project-owned IDs across current content, history, entities, comments and workspace', () => {
		const input = createCadenceTestBundle();
		const before = structuredClone(input);
		let counter = 0;
		const result = remapCadenceBundleAsCopy(input, {
			idFactory: (kind) => `${kind}-copy-${++counter}`
		});
		const copy = result.bundle;

		expect(input).toEqual(before);
		expect(result.targetProjectId).not.toBe(result.sourceProjectId);
		expect(result.targetDocumentId).not.toBe(result.sourceDocumentId);
		expect(copy.manifest.projectId).toBe(result.targetProjectId);
		expect(copy.screenplay.projectId).toBe(result.targetProjectId);
		expect(copy.screenplay.id).toBe(result.targetDocumentId);

		const copiedHeading = copy.screenplay.elements.find(
			(element) => element.type === 'scene_heading'
		);
		const copiedAction = copy.screenplay.elements.find((element) => element.text.includes('المطر'));
		const copiedCue = copy.screenplay.elements.find((element) => element.type === 'character');
		const copiedDialogue = copy.screenplay.elements.find((element) => element.type === 'dialogue');
		expect(copiedHeading?.id).not.toBe('heading-1');
		expect(copiedHeading?.sceneId).not.toBe('scene-1');
		expect(copiedAction?.sceneId).toBe(copiedHeading?.sceneId);
		expect(copiedCue?.characterId).not.toBe('character-1');
		expect(copiedDialogue?.characterId).toBe(copiedCue?.characterId);
		if (copiedDialogue?.type === 'dialogue') {
			expect(copiedDialogue.metadata.dualDialogueGroupId).not.toBe('dual-1');
		}

		const snapshot = copy.history.snapshots[0];
		expect(snapshot.id).not.toBe('snapshot-1');
		expect(snapshot.projectId).toBe(copy.manifest.projectId);
		expect(snapshot.documentId).toBe(copy.screenplay.id);
		expect(snapshot.document.elements.find((element) => element.text.includes('المطر'))?.id).toBe(
			copiedAction?.id
		);
		expect(
			snapshot.document.elements.find((element) => element.text === 'Earlier ending.')?.id
		).not.toBe('historical-only');

		const root = copy.entities.comments.find((comment) => comment.parentId === null)!;
		const reply = copy.entities.comments.find((comment) => comment.parentId !== null)!;
		expect(root.id).not.toBe('comment-root');
		expect(root.projectId).toBe(copy.manifest.projectId);
		expect(root.documentId).toBe(copy.screenplay.id);
		expect(root.elementId).toBe(copiedAction?.id);
		expect(root.sceneId).toBe(copiedHeading?.sceneId);
		expect(root.authorId).toBe('local-author');
		expect(reply.parentId).toBe(root.id);
		expect(reply.threadId).toBe(root.id);

		const character = copy.entities.characters[0];
		expect(character.id).toBe(copiedCue?.characterId);
		expect(character.relationships[0].characterId).toBe(character.id);
		expect(character.firstAppearanceSceneId).toBe(copiedHeading?.sceneId);
		expect(copy.entities.locations[0].id).not.toBe('location-1');
		expect(copy.entities.projectNote?.id).not.toBe('note-1');
		expect(copy.entities.projectNote?.projectId).toBe(copy.manifest.projectId);
		expect(copy.history.writingSessions[0].id).not.toBe('session-1');
		expect(copy.history.writingSessions[0].projectId).toBe(copy.manifest.projectId);

		expect(copy.workspace.activeSceneId).toBe(copiedHeading?.sceneId);
		expect(copy.workspace.activeElementId).toBe(copiedAction?.id);
		expect(copy.workspace.cursor?.elementId).toBe(copiedAction?.id);
		expect(copy.workspace.cardSegments[0].sceneId).toBe(copiedHeading?.sceneId);
		expect(copy.workspace.cardSegments[0].breakBeforeElementIds).toEqual([copiedDialogue?.id]);
		expect(copy.workspace.collapsedSceneIds).toEqual([copiedHeading?.sceneId]);

		const reread = readCadenceArchive(buildCadenceArchive(copy));
		expect(reread.bundle).toEqual(copy);
	});

	it('rejects an orphan comment anchor before copy remapping', () => {
		const input = createCadenceTestBundle();
		input.entities.comments.push({
			id: 'orphan-comment',
			projectId: 'project-1',
			documentId: 'document-1',
			sceneId: null,
			elementId: 'deleted-element',
			rangeStart: null,
			rangeEnd: null,
			body: 'Keep this orphaned note.',
			authorId: 'local-author',
			authorName: 'A. Writer',
			createdAt: TEST_TIMESTAMP,
			updatedAt: TEST_TIMESTAMP,
			status: 'open',
			resolvedAt: null,
			threadId: 'orphan-comment',
			parentId: null,
			version: 1
		});
		expect(() => remapCadenceBundleAsCopy(input)).toThrowError(
			expect.objectContaining({ code: 'broken_reference' })
		);
	});

	it('fails rather than reusing source or duplicate IDs from a broken allocator', () => {
		try {
			remapCadenceBundleAsCopy(createCadenceTestBundle(), {
				idFactory: () => 'project-1'
			});
			expect.unreachable('Expected the broken allocator to fail');
		} catch (error) {
			expect(error).toBeInstanceOf(CadenceFileError);
			expect((error as CadenceFileError).code).toBe('invalid_data');
		}
	});
});
