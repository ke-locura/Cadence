import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '$lib/db/cadence-db';
import { documentsRepo } from '$lib/db';
import { createProjectFromTemplate } from '$lib/stores/project-store';
import { EditorSession } from '$lib/stores/editor-store.svelte';
import { WorkspaceState } from '$lib/stores/workspace-store.svelte';
import { deriveSceneRanges } from '$lib/screenplay';
import {
	addFirstScene,
	addSceneRelativeTo,
	deleteActiveScene,
	duplicateSceneCard,
	moveSceneByOffset,
	restoreRecentlyDeletedScene,
	type SceneOrderingContext
} from './scene-ordering';

async function clearDb(): Promise<void> {
	const db = getDb();
	await db.projects.clear();
	await db.documents.clear();
	await db.snapshots.clear();
	await db.sessions.clear();
	await db.workspaces.clear();
}

/** A session holding three named scenes, plus its workspace state. */
async function threeSceneBoard(): Promise<SceneOrderingContext> {
	const project = await createProjectFromTemplate({ title: 'Ordering', format: 'blank' });
	const document = await documentsRepo.getDocument(project.documentId);
	if (!document) throw new Error('fixture document missing');

	const session = new EditorSession(project, document);
	const workspace = WorkspaceState.create(project.id, 'cards');
	const context = { session, workspace };

	addFirstScene(context);
	for (const heading of ['INT. KITCHEN - DAY', 'INT. HALL - NIGHT', 'EXT. ROAD - DAWN']) {
		const scenes = session.scenes;
		const last = scenes[scenes.length - 1];
		session.updateSceneMeta(last.headingElementId, { text: heading });
		if (heading !== 'EXT. ROAD - DAWN') addSceneRelativeTo(context, last, 'after');
	}
	return context;
}

function headings(context: SceneOrderingContext): string[] {
	return context.session.scenes.map((scene) => scene.heading);
}

beforeEach(clearDb);

describe('scene ordering', () => {
	it('creates the first scene when the screenplay has none', async () => {
		const project = await createProjectFromTemplate({ title: 'First', format: 'blank' });
		const document = await documentsRepo.getDocument(project.documentId);
		if (!document) throw new Error('fixture document missing');
		const context = {
			session: new EditorSession(project, document),
			workspace: WorkspaceState.create(project.id, 'cards')
		};

		const result = addFirstScene(context);

		expect(result.sceneId).toBeTruthy();
		expect(context.session.scenes).toHaveLength(1);
	});

	it('adds scenes before and after the active scene', async () => {
		const context = await threeSceneBoard();
		const middle = context.session.scenes[1];

		addSceneRelativeTo(context, middle, 'before');
		expect(context.session.scenes).toHaveLength(4);
		expect(context.session.scenes[1].heading).not.toBe(middle.heading);

		addSceneRelativeTo(context, middle, 'after');
		expect(context.session.scenes).toHaveLength(5);
	});

	it('moves a scene up and down and reports the scene to keep selected', async () => {
		const context = await threeSceneBoard();
		const before = headings(context);
		const middle = context.session.scenes[1];

		const moved = moveSceneByOffset(context, middle, -1);

		expect(moved.sceneId).toBe(middle.id);
		expect(headings(context)).toEqual([before[1], before[0], before[2]]);

		moveSceneByOffset(context, context.session.scenes[0], 1);
		expect(headings(context)).toEqual(before);
	});

	it('refuses to move past either end of the screenplay', async () => {
		const context = await threeSceneBoard();
		const before = headings(context);

		expect(moveSceneByOffset(context, context.session.scenes[0], -1).sceneId).toBeNull();
		expect(moveSceneByOffset(context, context.session.scenes[2], 1).sceneId).toBeNull();
		expect(headings(context)).toEqual(before);
	});

	it('restores a deleted scene with its heading, position and card segments', async () => {
		const context = await threeSceneBoard();
		const { session, workspace } = context;
		const before = headings(context);
		const middle = session.scenes[1];
		workspace.setCardSegments(middle.id, ['segment-a', 'segment-b']);

		const deleted = deleteActiveScene(context, middle);

		expect(session.scenes).toHaveLength(2);
		expect(headings(context)).toEqual([before[0], before[2]]);
		expect(deleted.sceneId).toBeTruthy();
		expect(workspace.cardSegments[middle.id]).toBeUndefined();
		expect(session.recentlyDeletedScene).not.toBeNull();

		const restored = restoreRecentlyDeletedScene(context);

		expect(headings(context)).toEqual(before);
		expect(restored.sceneId).toBeTruthy();
		expect(session.recentlyDeletedScene).toBeNull();
		expect(workspace.cardSegments[middle.id]).toEqual(['segment-a', 'segment-b']);
	});

	it('keeps every other scene intact when one is deleted', async () => {
		const context = await threeSceneBoard();
		const survivingText = context.session.document.elements
			.filter((element) => element.sceneId !== context.session.scenes[1].id)
			.map((element) => element.text);

		deleteActiveScene(context, context.session.scenes[1]);

		for (const text of survivingText) {
			expect(context.session.document.elements.some((element) => element.text === text)).toBe(true);
		}
	});

	it('restoring with nothing deleted is a no-op', async () => {
		const context = await threeSceneBoard();
		const before = headings(context);

		expect(restoreRecentlyDeletedScene(context).sceneId).toBeNull();
		expect(headings(context)).toEqual(before);
	});

	it('duplicates a scene card without copying bound body content', async () => {
		const context = await threeSceneBoard();
		const source = context.session.scenes[0];
		context.session.updateSceneMeta(source.headingElementId, {
			summary: 'A summary worth copying',
			cardStatus: 'revised'
		});
		const refreshed = context.session.scenes[0];

		const result = duplicateSceneCard(context, refreshed);

		expect(context.session.scenes).toHaveLength(4);
		const copy = context.session.scenes.find((scene) => scene.id === result.sceneId);
		expect(copy?.heading).toBe(refreshed.heading);
		expect(copy?.summary).toBe('A summary worth copying');
		expect(copy?.cardStatus).toBe('revised');
		// The copy is a fresh scene identity, never a shared reference.
		expect(copy?.id).not.toBe(refreshed.id);
	});

	it('keeps every scene id unique after add, duplicate, move and restore', async () => {
		const context = await threeSceneBoard();

		duplicateSceneCard(context, context.session.scenes[0]);
		addSceneRelativeTo(context, context.session.scenes[1], 'after');
		moveSceneByOffset(context, context.session.scenes[2], -1);
		deleteActiveScene(context, context.session.scenes[0]);
		restoreRecentlyDeletedScene(context);

		const ids = deriveSceneRanges(context.session.document).map((scene) => scene.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
