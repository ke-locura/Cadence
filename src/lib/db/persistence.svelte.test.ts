import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from './cadence-db';
import { documentsRepo, projectsRepo, snapshotsRepo } from './index';
import {
	createProjectFromTemplate,
	duplicateProjectWithDocument,
	loadWorkspaceData,
	listStoredProjects,
	renameProject
} from '$lib/stores/project-store';
import { EditorSession } from '$lib/stores/editor-store.svelte';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createTitlePageField,
	scriptDocumentSchema
} from '$lib/screenplay';

async function clearDb(): Promise<void> {
	const db = getDb();
	await db.comments.clear();
	await db.projects.clear();
	await db.documents.clear();
	await db.snapshots.clear();
	await db.sessions.clear();
	await db.notes.clear();
}

function advanceDocumentRevisions(session: EditorSession, count: number, prefix: string): void {
	for (let index = 1; index <= count; index += 1) {
		session.updateTitle(`${prefix} ${index}`);
	}
}

function replaceScreenplayBody(session: EditorSession, id: string, text: string): void {
	session.applyCanonicalDocument({
		...session.document,
		elements: [createAction({ id, position: 0, text })],
		revision: session.document.revision + 1,
		updatedAt: new Date().toISOString()
	});
}

function plainDocument(
	document: EditorSession['document']
): ReturnType<typeof scriptDocumentSchema.parse> {
	return scriptDocumentSchema.parse(document);
}

beforeEach(clearDb);

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('local persistence', () => {
	it('creates a project together with a starter document', async () => {
		const project = await createProjectFromTemplate({
			title: 'Test Project',
			format: 'short_film'
		});
		const stored = await projectsRepo.getProject(project.id);
		expect(stored?.title).toBe('Test Project');
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document?.elements.length).toBeGreaterThan(0);
	});

	it('persists an optional author in metadata and title-page fields', async () => {
		const project = await createProjectFromTemplate({
			title: 'Authored Project',
			author: '  Avery Stone  ',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document?.metadata.author).toBe('Avery Stone');
		expect(
			document?.elements.find(
				(element) => element.type === 'title_page_field' && element.metadata.field === 'author'
			)?.text
		).toBe('Avery Stone');
		expect(
			document?.elements.find(
				(element) => element.type === 'title_page_field' && element.metadata.field === 'title'
			)?.text
		).toBe('Authored Project');
	});

	it('rejects an empty project title before writing either record', async () => {
		await expect(createProjectFromTemplate({ title: '   ', format: 'feature' })).rejects.toThrow(
			'Enter a project title.'
		);
		expect(await projectsRepo.listProjects()).toHaveLength(0);
		expect(await getDb().documents.count()).toBe(0);
	});

	it('creates every advertised template as a valid project-document pair', async () => {
		for (const format of ['blank', 'feature', 'tv_episode', 'short_film'] as const) {
			const project = await createProjectFromTemplate({ title: `Template ${format}`, format });
			expect(await documentsRepo.getDocument(project.documentId)).toBeDefined();
		}
		expect(await projectsRepo.listProjects()).toHaveLength(4);
	});

	it('quarantines unsupported legacy formats without mutating them or hiding screenplays', async () => {
		const screenplay = await createProjectFromTemplate({
			title: 'Visible Script',
			format: 'blank'
		});
		const legacyRows = ['novel', 'storybook', 'stage_play', 'general_writing'].map(
			(format, index) => ({
				...screenplay,
				id: `legacy-${index}`,
				documentId: `legacy-document-${index}`,
				title: `Legacy ${format}`,
				format
			})
		);
		await getDb().projects.bulkPut(legacyRows as never);

		const visible = await listStoredProjects();
		expect(visible.map((project) => project.id)).toEqual([screenplay.id]);

		for (const legacy of legacyRows) {
			expect(await getDb().projects.get(legacy.id)).toEqual(legacy);
		}

		const directOpen = await loadWorkspaceData(legacyRows[0].id);
		expect(directOpen).toEqual({
			ok: false,
			error:
				'This saved project uses a writing format that is not available in screenplay-only Cadence. Its local data has been left untouched.'
		});
		expect(await getDb().projects.get(legacyRows[0].id)).toEqual(legacyRows[0]);
	});

	/**
	 * `storybook` was never an approved writing type and no creation or import
	 * path could ever write it, so this row cannot exist in the wild. The test
	 * pins the behaviour anyway: a row carrying a retired projectType is skipped,
	 * not converted, so removing a type from the union can never destroy data.
	 */
	it('quarantines a retired projectType without rewriting the stored row', async () => {
		const screenplay = await createProjectFromTemplate({
			title: 'Still Visible',
			format: 'blank'
		});
		const retiredRow = {
			...screenplay,
			id: 'retired-type-1',
			documentId: 'retired-document-1',
			title: 'Retired Type',
			projectType: 'storybook'
		};
		await getDb().projects.bulkPut([retiredRow] as never);

		const visible = await listStoredProjects();
		expect(visible.map((project) => project.id)).toEqual([screenplay.id]);
		expect(await getDb().projects.get(retiredRow.id)).toEqual(retiredRow);

		const directOpen = await loadWorkspaceData(retiredRow.id);
		expect(directOpen.ok).toBe(false);
		expect(await getDb().projects.get(retiredRow.id)).toEqual(retiredRow);
	});

	it('renames the project row and the screenplay title page together', async () => {
		const created = await createProjectFromTemplate({ title: 'Working Title', format: 'feature' });

		const renamed = await renameProject(created.id, '  Final Title  ');

		expect(renamed.title).toBe('Final Title');
		expect((await projectsRepo.getProject(created.id))?.title).toBe('Final Title');
		const document = await documentsRepo.getDocument(created.documentId);
		expect(document?.title).toBe('Final Title');
		const titleField = document?.elements.find(
			(element) => element.type === 'title_page_field' && element.metadata.field === 'title'
		);
		expect(titleField?.text).toBe('Final Title');
	});

	it('refuses an empty rename and leaves the stored title alone', async () => {
		const created = await createProjectFromTemplate({ title: 'Keep Me', format: 'blank' });

		await expect(renameProject(created.id, '   ')).rejects.toThrow('Enter a project title.');
		expect((await projectsRepo.getProject(created.id))?.title).toBe('Keep Me');
	});

	it('refuses to rename a project that is not on this device', async () => {
		await expect(renameProject('no-such-project', 'Anything')).rejects.toThrow(
			'This project could not be found on this device.'
		);
	});

	it('duplicates a project with fresh identities and remapped references', async () => {
		const sourceProject = await createProjectFromTemplate({ title: 'Original', format: 'blank' });
		const initial = await documentsRepo.getDocument(sourceProject.documentId);
		expect(initial).toBeDefined();
		if (!initial) return;

		const sourceDocument = createScriptDocument({
			...initial,
			id: initial.id,
			projectId: sourceProject.id,
			title: sourceProject.title,
			elements: [
				createTitlePageField({
					id: 'title-1',
					position: 0,
					text: sourceProject.title,
					metadata: { field: 'title' }
				}),
				createSceneHeading({
					id: 'heading-1',
					position: 1,
					sceneId: 'scene-1',
					text: 'INT. ROOM - NIGHT',
					metadata: { interiorExterior: 'INT.', location: 'ROOM', timeOfDay: 'NIGHT' }
				}),
				createAction({
					id: 'action-1',
					position: 2,
					sceneId: 'scene-1',
					text: 'Rain hits the window.'
				}),
				createCharacterCue({
					id: 'cue-1',
					position: 3,
					sceneId: 'scene-1',
					characterId: 'character-1',
					text: 'MAYA',
					metadata: { name: 'MAYA' }
				}),
				createParenthetical({
					id: 'parenthetical-1',
					position: 4,
					sceneId: 'scene-1',
					characterId: 'character-1',
					text: '(quietly)'
				}),
				createDialogue({
					id: 'dialogue-1',
					position: 5,
					sceneId: 'scene-1',
					characterId: 'character-1',
					text: 'We should go.',
					metadata: { dualDialogueGroupId: 'dual-1' }
				}),
				createDialogue({
					id: 'dialogue-2',
					position: 6,
					sceneId: 'scene-1',
					characterId: 'character-1',
					text: 'Now.',
					metadata: { dualDialogueGroupId: 'dual-1' }
				})
			],
			metadata: { author: 'Avery Stone' }
		});
		await documentsRepo.saveDocument(sourceDocument);

		const duplicate = await duplicateProjectWithDocument(sourceProject.id, 'Original Copy Two');
		const copiedDocument = await documentsRepo.getDocument(duplicate.documentId);
		expect(copiedDocument).toBeDefined();
		if (!copiedDocument) return;

		expect(duplicate.id).not.toBe(sourceProject.id);
		expect(copiedDocument.id).not.toBe(sourceDocument.id);
		expect(copiedDocument.projectId).toBe(duplicate.id);
		expect(copiedDocument.title).toBe('Original Copy Two');
		expect(copiedDocument.metadata.author).toBe('Avery Stone');
		expect(copiedDocument.elements.map((element) => element.id)).not.toEqual(
			sourceDocument.elements.map((element) => element.id)
		);
		expect(
			copiedDocument.elements.find(
				(element) => element.type === 'title_page_field' && element.metadata.field === 'title'
			)?.text
		).toBe('Original Copy Two');

		const copiedSceneIds = new Set(
			copiedDocument.elements.map((element) => element.sceneId).filter(Boolean)
		);
		const copiedCharacterIds = new Set(
			copiedDocument.elements.map((element) => element.characterId).filter(Boolean)
		);
		expect(copiedSceneIds.size).toBe(1);
		expect(copiedSceneIds.has('scene-1')).toBe(false);
		expect(copiedCharacterIds.size).toBe(1);
		expect(copiedCharacterIds.has('character-1')).toBe(false);
		const copiedDialogueGroups = copiedDocument.elements
			.filter((element) => element.type === 'dialogue')
			.map((element) => element.metadata.dualDialogueGroupId);
		expect(new Set(copiedDialogueGroups).size).toBe(1);
		expect(copiedDialogueGroups).not.toContain('dual-1');
		expect(await projectsRepo.listProjects()).toHaveLength(2);
	});

	it('recovers the latest saved screenplay after a simulated reload', async () => {
		const project = await createProjectFromTemplate({ title: 'Reload', format: 'blank' });
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const edited = {
			...document,
			elements: [
				...document.elements,
				createAction({ id: 'added', position: document.elements.length, text: 'Added later.' })
			],
			revision: document.revision + 1
		};
		await documentsRepo.saveDocument(edited);

		const reloaded = await loadWorkspaceData(project.id);
		expect(reloaded.ok).toBe(true);
		if (reloaded.ok) {
			expect(reloaded.document.elements.some((element) => element.text === 'Added later.')).toBe(
				true
			);
		}
	});

	it('debounces rapid edits into one write and flushes a pending save on demand', async () => {
		const project = await createProjectFromTemplate({ title: 'Autosave', format: 'blank' });
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const saveDocument = vi.spyOn(getDb().documents, 'put');
		const session = new EditorSession(project, document);
		vi.useFakeTimers();
		session.updateTitle('Autosave one');
		session.updateTitle('Autosave two');
		session.updateTitle('Autosave final');

		expect(session.saveStatus).toBe('unsaved');
		expect(saveDocument).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(799);
		expect(saveDocument).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		await session.saveNow();
		expect(saveDocument).toHaveBeenCalledTimes(1);
		expect((await documentsRepo.getDocument(document.id))?.title).toBe('Autosave final');

		session.updateTitle('Flushed immediately');
		await session.saveNow();
		expect(saveDocument).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(saveDocument).toHaveBeenCalledTimes(2);
	});

	it('restores the newest valid recovery snapshot when the canonical document is missing', async () => {
		const project = await createProjectFromTemplate({
			title: 'Interrupted write',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const recoverable = {
			...document,
			elements: [createAction({ id: 'recovered-action', position: 0, text: 'Still here.' })],
			revision: document.revision + 1,
			updatedAt: new Date().toISOString()
		};
		await snapshotsRepo.createSnapshot({ document: recoverable, kind: 'auto' });
		await documentsRepo.deleteDocument(document.id);

		const loaded = await loadWorkspaceData(project.id);
		expect(loaded.ok).toBe(true);
		if (!loaded.ok) return;
		expect(loaded.recovered).toBe(true);
		expect(loaded.document.elements[0].text).toBe('Still here.');
		expect((await documentsRepo.getDocument(document.id))?.elements[0].text).toBe('Still here.');
	});

	it('stores snapshots that can be listed and read back for restore', async () => {
		const document = createScriptDocument({
			elements: [createAction({ id: 'a', position: 0, text: 'Snapshot me.' })]
		});
		await documentsRepo.saveDocument(document);
		const snapshot = await snapshotsRepo.createSnapshot({
			document,
			kind: 'manual',
			label: 'v1'
		});
		const list = await snapshotsRepo.listSnapshots(document.id);
		expect(list).toHaveLength(1);
		const restored = await snapshotsRepo.getSnapshot(snapshot.id);
		expect(restored?.label).toBe('v1');
		expect(restored?.document.elements[0].text).toBe('Snapshot me.');
	});

	it('stores an automatic snapshot from reactive editor state without a clone failure', async () => {
		const project = await createProjectFromTemplate({
			title: 'Reactive recovery',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const session = new EditorSession(project, document);
		advanceDocumentRevisions(session, 40, 'Reactive recovery');
		const expected = plainDocument(session.document);
		await session.saveNow();

		expect(session.saveStatus).toBe('saved');
		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(1);
		expect(snapshots[0]).toMatchObject({
			kind: 'auto',
			revision: expected.revision,
			documentId: document.id,
			projectId: project.id
		});
		expect(snapshots[0]?.document).toEqual(expected);
		expect(await documentsRepo.getDocument(document.id)).toEqual(expected);
	});

	it('snapshots the exact canonical document saved when another edit arrives in flight', async () => {
		const project = await createProjectFromTemplate({
			title: 'Snapshot save race',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const session = new EditorSession(project, document);
		advanceDocumentRevisions(session, 40, 'Captured save');
		const captured = plainDocument(session.document);
		const documentsTable = getDb().documents;
		const persistDocument = documentsTable.put.bind(documentsTable);
		vi.spyOn(documentsTable, 'put').mockImplementationOnce((storedDocument, key) => {
			return persistDocument(storedDocument, key).then((id) => {
				session.updateTitle('Edit arriving during save');
				return id;
			});
		});

		await session.saveNow();

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(1);
		expect(snapshots[0]?.revision).toBe(captured.revision);
		expect(snapshots[0]?.document).toEqual(captured);
		const stored = await documentsRepo.getDocument(document.id);
		expect(stored?.revision).toBe(captured.revision + 1);
		expect(stored?.title).toBe('Edit arriving during save');
		expect(session.saveStatus).toBe('saved');
	});

	it('keeps autosnapshot cadence across a database close and project reopen', async () => {
		const project = await createProjectFromTemplate({
			title: 'Reopen cadence',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const firstSession = new EditorSession(project, document);
		advanceDocumentRevisions(firstSession, 20, 'Before reopen');
		await firstSession.saveNow();
		expect(await snapshotsRepo.listSnapshots(document.id)).toEqual([]);
		await firstSession.dispose();

		getDb().close();
		await getDb().open();
		const reopened = await loadWorkspaceData(project.id);
		expect(reopened.ok).toBe(true);
		if (!reopened.ok) return;

		const secondSession = new EditorSession(reopened.project, reopened.document);
		advanceDocumentRevisions(secondSession, 20, 'After reopen');
		const expected = plainDocument(secondSession.document);
		await secondSession.saveNow();

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(1);
		expect(snapshots[0]?.revision).toBe(document.revision + 40);
		expect(snapshots[0]?.document).toEqual(expected);
	});

	it('keeps replacement-stream cadence across reopen when older history has a higher revision', async () => {
		const project = await createProjectFromTemplate({
			title: 'Replacement reopen cadence',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const historical = scriptDocumentSchema.parse({ ...document, revision: 100 });
		const historicalSnapshot = await snapshotsRepo.createSnapshot({
			document: historical,
			kind: 'auto'
		});
		const replacement = scriptDocumentSchema.parse({
			...document,
			revision: 1,
			elements: [createAction({ id: 'replacement-reopen', position: 0, text: 'New stream.' })]
		});
		await documentsRepo.saveDocument(replacement);

		const firstSession = new EditorSession(project, replacement);
		advanceDocumentRevisions(firstSession, 20, 'Replacement before reopen');
		await firstSession.saveNow();
		expect(await snapshotsRepo.listSnapshots(document.id)).toEqual([historicalSnapshot]);
		await firstSession.dispose();

		getDb().close();
		await getDb().open();
		const reopened = await loadWorkspaceData(project.id);
		expect(reopened.ok).toBe(true);
		if (!reopened.ok) return;

		const secondSession = new EditorSession(reopened.project, reopened.document);
		advanceDocumentRevisions(secondSession, 20, 'Replacement after reopen');
		const expected = plainDocument(secondSession.document);
		await secondSession.saveNow();

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(2);
		expect(snapshots.some((snapshot) => snapshot.id === historicalSnapshot.id)).toBe(true);
		const replacementSnapshot = snapshots.find((snapshot) => snapshot.id !== historicalSnapshot.id);
		expect(replacementSnapshot?.revision).toBe(41);
		expect(replacementSnapshot?.document).toEqual(expected);
		expect(await documentsRepo.getDocument(document.id)).toEqual(expected);
	});

	it('adds automatic snapshots over multiple intervals without replacing earlier history', async () => {
		const project = await createProjectFromTemplate({
			title: 'Snapshot cycles',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const session = new EditorSession(project, document);
		advanceDocumentRevisions(session, 40, 'First cycle');
		await session.saveNow();
		const firstList = await snapshotsRepo.listSnapshots(document.id);
		expect(firstList).toHaveLength(1);
		const firstSnapshot = firstList[0];
		expect(firstSnapshot).toBeDefined();
		if (!firstSnapshot) return;
		const preservedFirstDocument = scriptDocumentSchema.parse(firstSnapshot.document);

		advanceDocumentRevisions(session, 39, 'Second cycle pending');
		await session.saveNow();
		expect(await snapshotsRepo.listSnapshots(document.id)).toHaveLength(1);

		advanceDocumentRevisions(session, 1, 'Second cycle complete');
		await session.saveNow();
		const secondList = await snapshotsRepo.listSnapshots(document.id);
		expect(secondList).toHaveLength(2);
		expect(new Set(secondList.map((snapshot) => snapshot.id)).size).toBe(2);
		expect(secondList.map((snapshot) => snapshot.revision).sort((a, b) => a - b)).toEqual([
			document.revision + 40,
			document.revision + 80
		]);
		expect(secondList.find((snapshot) => snapshot.id === firstSnapshot.id)?.document).toEqual(
			preservedFirstDocument
		);
	});

	it('uses the newest persisted checkpoint without replacing a higher abandoned revision', async () => {
		const project = await createProjectFromTemplate({
			title: 'Highest snapshot revision',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const higher = await snapshotsRepo.createSnapshot({
			document: { ...document, revision: 41 },
			kind: 'auto'
		});
		const newerButLower = await snapshotsRepo.createSnapshot({
			document: { ...document, revision: 10 },
			kind: 'auto'
		});
		await getDb().snapshots.update(higher.id, { createdAt: '2026-07-23T00:00:00.000Z' });
		await getDb().snapshots.update(newerButLower.id, { createdAt: '2026-07-24T00:00:00.000Z' });

		const current = scriptDocumentSchema.parse({ ...document, revision: 50 });
		await documentsRepo.saveDocument(current);
		const session = new EditorSession(project, current);
		await session.saveNow();

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(3);
		expect(snapshots.some((snapshot) => snapshot.id === higher.id)).toBe(true);
		expect(snapshots.some((snapshot) => snapshot.id === newerButLower.id)).toBe(true);
		const currentCheckpoint = snapshots.find(
			(snapshot) => snapshot.id !== higher.id && snapshot.id !== newerButLower.id
		);
		expect(currentCheckpoint?.revision).toBe(50);
	});

	it('rebases autosnapshot cadence after a persisted replacement restarts revisions', async () => {
		const project = await createProjectFromTemplate({
			title: 'Replacement cadence',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const historical = scriptDocumentSchema.parse({ ...document, revision: 100 });
		await snapshotsRepo.createSnapshot({ document: historical, kind: 'auto' });
		const replacement = scriptDocumentSchema.parse({
			...document,
			revision: 1,
			elements: [createAction({ id: 'replacement', position: 0, text: 'Replacement opening.' })]
		});
		await documentsRepo.saveDocument(replacement);

		const session = new EditorSession(project, replacement);
		advanceDocumentRevisions(session, 40, 'Replacement cycle');
		const expected = plainDocument(session.document);
		await session.saveNow();

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(2);
		expect(snapshots.some((snapshot) => snapshot.revision === expected.revision)).toBe(true);
		expect(snapshots.find((snapshot) => snapshot.revision === 100)?.document).toEqual(historical);
	});

	it('preserves exact named drafts across database reopen and restores without history loss', async () => {
		const project = await createProjectFromTemplate({
			title: 'Durable named drafts',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const firstSession = new EditorSession(project, document);
		replaceScreenplayBody(firstSession, 'named-v1', 'The first exact draft remains.');
		const firstExpected = plainDocument(firstSession.document);
		await firstSession.createManualSnapshot('Revision one', 'blue');
		replaceScreenplayBody(firstSession, 'named-v2', 'The second exact draft remains.');
		const secondExpected = plainDocument(firstSession.document);
		await firstSession.createManualSnapshot('Revision two', 'pink');
		const beforeClose = await snapshotsRepo.listSnapshots(document.id);
		expect(beforeClose).toHaveLength(2);
		await firstSession.dispose();

		getDb().close();
		await getDb().open();
		const afterOpen = await snapshotsRepo.listSnapshots(document.id);
		expect(afterOpen).toHaveLength(2);
		expect(afterOpen.find((snapshot) => snapshot.label === 'Revision one')?.document).toEqual(
			firstExpected
		);
		expect(afterOpen.find((snapshot) => snapshot.label === 'Revision two')?.document).toEqual(
			secondExpected
		);

		const loaded = await loadWorkspaceData(project.id);
		expect(loaded.ok).toBe(true);
		if (!loaded.ok) return;
		const reopenedSession = new EditorSession(loaded.project, loaded.document);
		replaceScreenplayBody(reopenedSession, 'current-v3', 'Current work must get a safety copy.');
		await reopenedSession.saveNow();
		const firstSnapshot = afterOpen.find((snapshot) => snapshot.label === 'Revision one');
		expect(firstSnapshot).toBeDefined();
		if (!firstSnapshot) return;
		expect(await reopenedSession.restoreSnapshot(firstSnapshot.id)).toBe(true);

		const restored = await documentsRepo.getDocument(document.id);
		expect(restored?.elements).toEqual(firstExpected.elements);
		const afterRestore = await snapshotsRepo.listSnapshots(document.id);
		expect(afterRestore).toHaveLength(3);
		expect(afterRestore.some((snapshot) => snapshot.id === firstSnapshot.id)).toBe(true);
		const safetyCopy = afterRestore.find(
			(snapshot) => snapshot.label === 'Before restore: Revision one'
		);
		expect(safetyCopy?.document.elements).toHaveLength(1);
		expect(safetyCopy?.document.elements[0]).toMatchObject({
			id: 'current-v3',
			type: 'action',
			text: 'Current work must get a safety copy.'
		});
	});

	it('preserves a named pre-restore snapshot and persists the restored draft', async () => {
		const project = await createProjectFromTemplate({ title: 'Restore', format: 'blank' });
		const initial = await documentsRepo.getDocument(project.documentId);
		expect(initial).toBeDefined();
		if (!initial) return;

		const target = {
			...initial,
			title: 'Historical title',
			elements: [createAction({ id: 'old', position: 0, text: 'Earlier draft.' })],
			revision: initial.revision + 1,
			updatedAt: new Date().toISOString()
		};
		const targetSnapshot = await snapshotsRepo.createSnapshot({
			document: target,
			kind: 'manual',
			label: 'First draft'
		});
		const current = {
			...target,
			title: project.title,
			elements: [createAction({ id: 'current', position: 0, text: 'Current draft.' })],
			revision: target.revision + 1,
			updatedAt: new Date().toISOString()
		};
		await documentsRepo.saveDocument(current);
		const session = new EditorSession(project, current);

		expect(await session.restoreSnapshot(targetSnapshot.id)).toBe(true);
		const snapshots = await snapshotsRepo.listSnapshots(current.id);
		const safetyCopy = snapshots.find(
			(snapshot) => snapshot.label === 'Before restore: First draft'
		);
		expect(safetyCopy?.document.elements[0].text).toBe('Current draft.');
		const restoredDocument = await documentsRepo.getDocument(current.id);
		expect(restoredDocument?.elements[0].text).toBe('Earlier draft.');
		expect(restoredDocument?.title).toBe(project.title);
		expect(session.notice).toBe('Named draft restored.');
	});

	it('disposal cancels pending writes so cleanup cannot resurrect a deleted project', async () => {
		const project = await createProjectFromTemplate({ title: 'Delete safely', format: 'blank' });
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const session = new EditorSession(project, document);
		session.startSession();
		session.updateTitle('Unsaved rename');
		await session.dispose();
		await projectsRepo.deleteProject(project.id);
		await session.endSession();
		await new Promise((resolve) => setTimeout(resolve, 900));

		expect(await projectsRepo.getProject(project.id)).toBeUndefined();
		expect(await documentsRepo.getDocument(project.documentId)).toBeUndefined();
		expect(await getDb().sessions.where('projectId').equals(project.id).count()).toBe(0);
	});

	it('disposal waits for an autosave already in flight before deletion', async () => {
		const project = await createProjectFromTemplate({
			title: 'Delete after save',
			format: 'blank'
		});
		const document = await documentsRepo.getDocument(project.documentId);
		expect(document).toBeDefined();
		if (!document) return;

		const session = new EditorSession(project, document);
		session.updateTitle('Saving rename');
		const saving = session.saveNow();
		await session.dispose();
		await saving;
		await projectsRepo.deleteProject(project.id);
		await session.endSession();

		expect(await projectsRepo.getProject(project.id)).toBeUndefined();
		expect(await documentsRepo.getDocument(project.documentId)).toBeUndefined();
	});

	it('fails clearly when a project cannot be found', async () => {
		const result = await loadWorkspaceData(`missing-${Math.random().toString(36).slice(2)}`);
		expect(result.ok).toBe(false);
	});
});
