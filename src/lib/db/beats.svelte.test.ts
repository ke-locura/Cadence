import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from './cadence-db';
import { beatsRepo } from './index';
import { resolveBeatSceneLink } from './repositories/beats';
import {
	createAction,
	createSceneHeading,
	createScriptDocument,
	moveScene,
	type ScriptDocument
} from '$lib/screenplay';

/**
 * Beats, and the promise that ideas outlive scenes.
 *
 * The reference tests are the point of this file. A beat holds a stable scene
 * id, and the things a writer does all day - renaming a scene, moving it,
 * renumbering it, rewriting its heading - must not break that link. Cutting the
 * scene must not delete the beat.
 *
 * Run against real IndexedDB, because what is being proved is that the stored
 * reference survives, not that the types line up.
 */

const PROJECT_ID = 'project-beats';
const SCENE_A = 'scene-a';
const SCENE_B = 'scene-b';

function screenplay(scenes: readonly string[]): ScriptDocument {
	let position = 0;
	const elements = scenes.flatMap((sceneId, index) => [
		createSceneHeading({
			id: `heading-${sceneId}`,
			position: position++,
			sceneId,
			text: `INT. ROOM ${index + 1} - DAY`,
			metadata: { interiorExterior: 'INT.', location: `ROOM ${index + 1}`, timeOfDay: 'DAY' }
		}),
		createAction({
			id: `action-${sceneId}`,
			position: position++,
			sceneId,
			text: 'Something happens.'
		})
	]);
	return createScriptDocument({ id: 'doc-beats', projectId: PROJECT_ID, elements });
}

beforeEach(async () => {
	await getDb().beats.clear();
});

async function beatLinkedTo(sceneId: string) {
	return beatsRepo.createBeat({
		projectId: PROJECT_ID,
		title: 'She finds the key',
		description: 'The key was in her pocket the whole time.',
		sceneId
	});
}

describe('the reference survives ordinary editing', () => {
	it('survives the scene heading being rewritten', async () => {
		const beat = await beatLinkedTo(SCENE_A);
		// A new heading on the same scene: the id is untouched.
		const renamed = screenplay([SCENE_A, SCENE_B]);
		const edited: ScriptDocument = {
			...renamed,
			elements: renamed.elements.map((element) =>
				element.id === `heading-${SCENE_A}` ? { ...element, text: 'EXT. HARBOUR - DAWN' } : element
			)
		};

		const link = resolveBeatSceneLink(beat, edited);
		expect(link.linked).toBe(true);
	});

	it('survives the scene being moved, which renumbers it', async () => {
		const beat = await beatLinkedTo(SCENE_A);
		const before = screenplay([SCENE_A, SCENE_B]);
		const moved = moveScene(before, SCENE_A, 1);

		// Scene A is now second, so its number changed and its id did not.
		const link = resolveBeatSceneLink(beat, moved);
		expect(link.linked).toBe(true);
		if (link.linked) expect(link.sceneId).toBe(SCENE_A);
	});

	it('survives a scene being inserted ahead of it', async () => {
		const beat = await beatLinkedTo(SCENE_B);
		const withNewFirstScene = screenplay(['scene-new', SCENE_A, SCENE_B]);
		expect(resolveBeatSceneLink(beat, withNewFirstScene).linked).toBe(true);
	});

	it('survives a reload', async () => {
		const beat = await beatLinkedTo(SCENE_A);
		// Read back through the repository, which is what a reload does.
		const reloaded = await beatsRepo.getBeat(beat.id);
		expect(reloaded?.sceneId).toBe(SCENE_A);
		expect(resolveBeatSceneLink(reloaded!, screenplay([SCENE_A])).linked).toBe(true);
	});
});

describe('when the scene is cut', () => {
	/** The promise: cutting a scene must not take the idea with it. */
	it('keeps the beat and reports it as orphaned', async () => {
		const beat = await beatLinkedTo(SCENE_A);
		const withoutSceneA = screenplay([SCENE_B]);

		const link = resolveBeatSceneLink(beat, withoutSceneA);
		expect(link.linked).toBe(false);
		expect(link.orphaned).toBe(true);
		if (link.orphaned) expect(link.previousSceneId).toBe(SCENE_A);

		// And the beat is still in storage, untouched.
		expect(await beatsRepo.getBeat(beat.id)).toBeDefined();
	});

	it('distinguishes an orphan from a beat that was never written', async () => {
		const orphan = await beatLinkedTo(SCENE_A);
		const unwritten = await beatsRepo.createBeat({
			projectId: PROJECT_ID,
			title: 'Something for act three'
		});
		const document = screenplay([SCENE_B]);

		expect(resolveBeatSceneLink(orphan, document).orphaned).toBe(true);
		expect(resolveBeatSceneLink(unwritten, document).orphaned).toBe(false);
		expect(resolveBeatSceneLink(unwritten, document).linked).toBe(false);
	});

	/**
	 * The rule that stops the software guessing. A recreated scene with the same
	 * heading is a different scene, and reattaching to it would be Cadence
	 * deciding something only the writer can decide.
	 */
	it('does not reattach to a new scene that merely looks the same', async () => {
		const beat = await beatLinkedTo(SCENE_A);
		// Same heading text, different stable id.
		const recreated = screenplay(['scene-recreated', SCENE_B]);
		expect(resolveBeatSceneLink(beat, recreated).orphaned).toBe(true);
	});

	it('links again when the writer relinks explicitly', async () => {
		const beat = await beatLinkedTo(SCENE_A);
		const recreated = screenplay(['scene-recreated']);
		expect(resolveBeatSceneLink(beat, recreated).orphaned).toBe(true);

		const relinked = await beatsRepo.linkBeatToScene(beat.id, 'scene-recreated');
		expect(resolveBeatSceneLink(relinked, recreated).linked).toBe(true);
	});

	it('collects every orphan for the desk to surface together', async () => {
		await beatLinkedTo(SCENE_A);
		await beatLinkedTo(SCENE_A);
		await beatLinkedTo(SCENE_B);

		const beats = await beatsRepo.listProjectBeats(PROJECT_ID);
		const orphans = beatsRepo.orphanedBeats(beats, screenplay([SCENE_B]));
		expect(orphans).toHaveLength(2);
	});
});

describe('the repository', () => {
	it('creates with a title alone', async () => {
		const beat = await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'An idea' });
		expect(beat.status).toBe('idea');
		expect(beat.sceneId).toBeNull();
		expect(beat.description).toBe('');
	});

	it('refuses a beat with no title', async () => {
		await expect(beatsRepo.createBeat({ projectId: PROJECT_ID, title: '   ' })).rejects.toThrow();
	});

	it('updates without disturbing identity or creation time', async () => {
		const beat = await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'Draft title' });
		const updated = await beatsRepo.updateBeat(beat.id, {
			title: 'Better title',
			status: 'confirmed'
		});
		expect(updated.id).toBe(beat.id);
		expect(updated.createdAt).toBe(beat.createdAt);
		expect(updated.status).toBe('confirmed');
	});

	/** Archiving is tidiness; cutting is a decision about the story. */
	it('separates archiving from the cut status', async () => {
		const beat = await beatsRepo.createBeat({
			projectId: PROJECT_ID,
			title: 'A scene that did not work',
			status: 'cut'
		});
		// Cut, but still on the board where the writer can see it.
		expect(await beatsRepo.listProjectBeats(PROJECT_ID)).toHaveLength(1);

		await beatsRepo.archiveBeat(beat.id);
		expect(await beatsRepo.listProjectBeats(PROJECT_ID)).toHaveLength(0);
		expect(await beatsRepo.listArchivedBeats(PROJECT_ID)).toHaveLength(1);

		await beatsRepo.restoreBeat(beat.id);
		expect(await beatsRepo.listProjectBeats(PROJECT_ID)).toHaveLength(1);
	});

	it('lists several beats against one scene', async () => {
		await beatLinkedTo(SCENE_A);
		await beatLinkedTo(SCENE_A);
		expect(await beatsRepo.listSceneBeats(PROJECT_ID, SCENE_A)).toHaveLength(2);
	});

	it('filters by status', async () => {
		await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'One', status: 'idea' });
		await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'Two', status: 'written' });
		expect(await beatsRepo.listProjectBeats(PROJECT_ID, { status: 'written' })).toHaveLength(1);
	});

	it('finds the beats that were never written', async () => {
		await beatLinkedTo(SCENE_A);
		await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'Unwritten' });
		const beats = await beatsRepo.listProjectBeats(PROJECT_ID);
		expect(beatsRepo.unlinkedBeats(beats)).toHaveLength(1);
	});

	it('keeps the order dense when a beat is moved', async () => {
		const first = await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'First' });
		await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'Second' });
		await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'Third' });

		const reordered = await beatsRepo.reorderBeat(PROJECT_ID, first.id, 2);
		expect(reordered.map((beat) => beat.title)).toEqual(['Second', 'Third', 'First']);
		expect(reordered.map((beat) => beat.sortOrder)).toEqual([0, 1, 2]);
	});

	it('remembers where a beat was placed on the board', async () => {
		const beat = await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'Placed' });
		await beatsRepo.moveBeat(beat.id, 240, 120);
		const reloaded = await beatsRepo.getBeat(beat.id);
		expect(reloaded?.boardX).toBe(240);
		expect(reloaded?.boardY).toBe(120);
	});

	it('remembers the annotation a beat came from', async () => {
		const beat = await beatsRepo.createBeat({
			projectId: PROJECT_ID,
			title: 'From a highlight',
			sourceAnnotationId: 'annotation-1'
		});
		expect((await beatsRepo.getBeat(beat.id))?.sourceAnnotationId).toBe('annotation-1');
	});
});

describe('beats and annotations stay separate', () => {
	it('does not put beats in the comments table', async () => {
		await beatsRepo.createBeat({ projectId: PROJECT_ID, title: 'A beat' });
		const db = getDb();
		expect(await db.beats.count()).toBe(1);
		// An annotation is a mark on the screenplay; a beat is an idea about it.
		expect(await db.comments.where('projectId').equals(PROJECT_ID).count()).toBe(0);
	});
});
