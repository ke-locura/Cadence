import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	getDb,
	type Snapshot,
	type StoredDocument,
	type StoredProjectEntities,
	type WritingSession
} from '$lib/db/cadence-db';
import { scriptCommentSchema, type ScriptComment } from '$lib/comments/types';
import { projectSchema, type Project, type ProjectNote } from '$lib/project/types';
import { createAction, createScriptDocument, type ScriptDocument } from '$lib/screenplay';
import { stageNote } from '$lib/db/repositories/notes';
import {
	createDefaultWorkspaceRecord,
	workspaceRecordSchema,
	type WorkspaceRecord
} from '$lib/workspace/schema';
import { readCadenceArchive } from './archive';
import { CadenceFileError } from './errors';
import {
	cadenceWorkspaceToRecord,
	exportCadenceProject,
	importCadenceBundle,
	matchingLocalProjectExists
} from './service';
import type { CadenceArchiveBundle } from './schemas';
import { createCadenceTestBundle, TEST_TIMESTAMP } from './test-utils';
import { validateCadenceBundle } from './validate';

const LOCAL_TIMESTAMP = '2026-07-21T08:30:00.000Z';

function testBundle(): CadenceArchiveBundle {
	return validateCadenceBundle(createCadenceTestBundle()).bundle;
}

async function clearDb(): Promise<void> {
	const db = getDb();
	await db.comments.clear();
	await db.projects.clear();
	await db.documents.clear();
	await db.snapshots.clear();
	await db.sessions.clear();
	await db.notes.clear();
	await db.workspaces.clear();
	await db.entities.clear();
}

async function putBundleDirectly(bundle: CadenceArchiveBundle): Promise<void> {
	const db = getDb();
	const project = projectSchema.parse({
		id: bundle.manifest.projectId,
		title: bundle.manifest.title,
		format: bundle.manifest.projectFormat,
		status: bundle.manifest.projectStatus,
		writingMode: bundle.workspace.writingMode,
		createdAt: bundle.manifest.createdAt,
		updatedAt: bundle.manifest.updatedAt,
		lastOpenedAt: null,
		documentId: bundle.screenplay.id,
		pageCount: 1,
		estimatedRuntimeMinutes: 1
	});
	const document: StoredDocument = {
		id: bundle.screenplay.id,
		projectId: project.id,
		document: bundle.screenplay as ScriptDocument,
		updatedAt: bundle.screenplay.updatedAt
	};
	const workspace = cadenceWorkspaceToRecord(project.id, bundle.workspace, TEST_TIMESTAMP);

	await db.transaction(
		'rw',
		[
			db.projects,
			db.documents,
			db.notes,
			db.comments,
			db.snapshots,
			db.sessions,
			db.workspaces,
			db.entities
		],
		async () => {
			await db.projects.put(project);
			await db.documents.put(document);
			await db.workspaces.put(workspace);
			await db.entities.put({
				projectId: project.id,
				characters: [...bundle.entities.characters],
				locations: [...bundle.entities.locations],
				updatedAt: bundle.manifest.updatedAt
			});
			if (bundle.entities.projectNote) {
				await db.notes.put(bundle.entities.projectNote as ProjectNote);
			}
			if (bundle.entities.comments.length > 0) {
				await db.comments.bulkPut([...bundle.entities.comments] as ScriptComment[]);
			}
			if (bundle.history.snapshots.length > 0) {
				await db.snapshots.bulkPut([...bundle.history.snapshots] as Snapshot[]);
			}
			if (bundle.history.writingSessions.length > 0) {
				await db.sessions.bulkPut([...bundle.history.writingSessions] as WritingSession[]);
			}
		}
	);
}

interface LocalFixture {
	project: Project;
	document: ScriptDocument;
	note: ProjectNote;
	comment: ScriptComment;
	snapshot: Snapshot;
	session: WritingSession;
	workspace: WorkspaceRecord;
	entities: StoredProjectEntities;
}

async function putStaleLocalProject(projectId = 'project-1'): Promise<LocalFixture> {
	const db = getDb();
	const document = createScriptDocument({
		id: 'local-document',
		projectId,
		title: 'Local draft before replacement',
		createdAt: LOCAL_TIMESTAMP,
		updatedAt: LOCAL_TIMESTAMP,
		metadata: { author: 'Local Writer' },
		elements: [
			createAction({
				id: 'local-action',
				position: 0,
				text: 'This local content must survive a failed transaction.',
				createdAt: LOCAL_TIMESTAMP,
				updatedAt: LOCAL_TIMESTAMP
			})
		]
	});
	const project = projectSchema.parse({
		id: projectId,
		title: document.title,
		format: 'blank',
		status: 'draft',
		writingMode: 'bound',
		createdAt: LOCAL_TIMESTAMP,
		updatedAt: LOCAL_TIMESTAMP,
		lastOpenedAt: LOCAL_TIMESTAMP,
		documentId: document.id,
		pageCount: 1,
		estimatedRuntimeMinutes: 1
	});
	const note: ProjectNote = {
		id: 'local-note',
		projectId,
		body: 'Local note',
		updatedAt: LOCAL_TIMESTAMP
	};
	const comment = scriptCommentSchema.parse({
		id: 'local-comment',
		projectId,
		documentId: document.id,
		sceneId: null,
		elementId: 'local-action',
		rangeStart: 0,
		rangeEnd: 4,
		body: 'Local comment',
		authorId: 'local-author',
		authorName: 'Local Writer',
		createdAt: LOCAL_TIMESTAMP,
		updatedAt: LOCAL_TIMESTAMP,
		status: 'open',
		resolvedAt: null,
		threadId: 'local-comment',
		parentId: null,
		version: 1
	});
	const snapshot: Snapshot = {
		id: 'local-snapshot',
		documentId: document.id,
		projectId,
		revision: document.revision,
		kind: 'manual',
		label: 'Local draft',
		revisionColor: 'pink',
		createdAt: LOCAL_TIMESTAMP,
		wordCount: 9,
		pageCount: 1,
		document
	};
	const session: WritingSession = {
		id: 'local-session',
		projectId,
		startedAt: LOCAL_TIMESTAMP,
		endedAt: LOCAL_TIMESTAMP,
		activeMs: 1_000,
		wordsAdded: 9,
		wordsRemoved: 0,
		scenesEdited: 0,
		pageCountStart: 0,
		pageCountEnd: 1
	};
	const workspace = workspaceRecordSchema.parse({
		...createDefaultWorkspaceRecord(projectId, 'bound', LOCAL_TIMESTAMP),
		activeElementId: 'local-action',
		cursorOffset: 7,
		zoom: 0.9,
		inspectorOpen: true,
		activeView: 'notes'
	});
	const entities: StoredProjectEntities = {
		projectId,
		characters: [],
		locations: [
			{
				id: 'local-location',
				name: 'LOCAL ROOM',
				description: 'Local location details',
				usage: 'interior',
				notes: 'Must survive a failed replacement.',
				createdAt: LOCAL_TIMESTAMP,
				updatedAt: LOCAL_TIMESTAMP
			}
		],
		updatedAt: LOCAL_TIMESTAMP
	};

	await db.transaction(
		'rw',
		[
			db.projects,
			db.documents,
			db.notes,
			db.comments,
			db.snapshots,
			db.sessions,
			db.workspaces,
			db.entities
		],
		async () => {
			await db.projects.put(project);
			await db.documents.put({
				id: document.id,
				projectId,
				document,
				updatedAt: document.updatedAt
			});
			await db.notes.put(note);
			await db.comments.put(comment);
			await db.snapshots.put(snapshot);
			await db.sessions.put(session);
			await db.workspaces.put(workspace);
			await db.entities.put(entities);
		}
	);
	return { project, document, note, comment, snapshot, session, workspace, entities };
}

async function projectRecords(projectId: string): Promise<{
	project: Project | undefined;
	documents: StoredDocument[];
	notes: ProjectNote[];
	comments: ScriptComment[];
	snapshots: Snapshot[];
	sessions: WritingSession[];
	workspace: WorkspaceRecord | undefined;
	entities: StoredProjectEntities | undefined;
}> {
	const db = getDb();
	return {
		project: await db.projects.get(projectId),
		documents: await db.documents.where('projectId').equals(projectId).sortBy('id'),
		notes: await db.notes.where('projectId').equals(projectId).sortBy('id'),
		comments: await db.comments.where('projectId').equals(projectId).sortBy('id'),
		snapshots: await db.snapshots.where('projectId').equals(projectId).sortBy('id'),
		sessions: await db.sessions.where('projectId').equals(projectId).sortBy('id'),
		workspace: await db.workspaces.get(projectId),
		entities: await db.entities.get(projectId)
	};
}

async function expectDatabaseEmpty(): Promise<void> {
	const db = getDb();
	expect(await db.projects.count()).toBe(0);
	expect(await db.documents.count()).toBe(0);
	expect(await db.notes.count()).toBe(0);
	expect(await db.comments.count()).toBe(0);
	expect(await db.snapshots.count()).toBe(0);
	expect(await db.sessions.count()).toBe(0);
	expect(await db.workspaces.count()).toBe(0);
	expect(await db.entities.count()).toBe(0);
}

beforeEach(clearDb);

afterEach(() => {
	vi.restoreAllMocks();
});

describe('native Cadence project service', () => {
	it('exports the canonical screenplay with its workspace, note, comments, snapshots and sessions', async () => {
		const source = testBundle();
		await putBundleDirectly(source);

		const exported = await exportCadenceProject(source.manifest.projectId);
		const reread = readCadenceArchive(await exported.blob.arrayBuffer()).bundle;

		expect(exported.fileName).toBe('Violet_Night.cadence');
		expect(exported.bundle.screenplay).toEqual(source.screenplay);
		expect(exported.bundle.entities.projectNote).toEqual(source.entities.projectNote);
		expect([...exported.bundle.entities.comments].sort((a, b) => a.id.localeCompare(b.id))).toEqual(
			[...source.entities.comments].sort((a, b) => a.id.localeCompare(b.id))
		);
		expect(exported.bundle.workspace).toEqual(source.workspace);
		expect(exported.bundle.history).toEqual(source.history);
		expect(reread).toEqual(exported.bundle);
	});

	it('imports as a copy with fresh identities and preserves every project-owned record', async () => {
		const source = testBundle();
		const result = await importCadenceBundle(source, 'copy');
		const records = await projectRecords(result.project.id);
		const document = records.documents[0]?.document;

		expect(result.mode).toBe('copy');
		expect(result.project.id).not.toBe(source.manifest.projectId);
		expect(result.project.documentId).not.toBe(source.screenplay.id);
		expect(await matchingLocalProjectExists(result.project.id)).toBe(true);
		expect(await matchingLocalProjectExists(source.manifest.projectId)).toBe(false);
		expect(document?.title).toBe(source.screenplay.title);
		expect(document?.metadata.author).toBe(source.screenplay.metadata.author);
		expect(records.notes.map((note) => note.body)).toEqual([source.entities.projectNote?.body]);
		expect(records.comments.map((comment) => comment.body).sort()).toEqual(
			source.entities.comments.map((comment) => comment.body).sort()
		);
		expect(records.snapshots.map((snapshot) => snapshot.label)).toEqual(['First draft']);
		expect(records.snapshots[0]?.documentId).toBe(result.project.documentId);
		expect(records.snapshots[0]?.projectId).toBe(result.project.id);
		expect(
			records.snapshots[0]?.document.elements.some((element) => element.text === 'Earlier ending.')
		).toBe(true);
		expect(records.sessions).toHaveLength(1);
		expect(records.sessions[0]).toMatchObject({
			projectId: result.project.id,
			activeMs: 30_000,
			wordsAdded: 12,
			wordsRemoved: 0,
			scenesEdited: 1,
			pageCountStart: 0,
			pageCountEnd: 0
		});
		expect(records.workspace).toEqual(result.workspace);
		expect(records.workspace).toMatchObject({
			projectId: result.project.id,
			writingMode: 'cards',
			zoom: 1.1,
			inspectorOpen: true,
			activeView: 'outline',
			cardStatusFilter: null,
			cardDetailsOpen: true,
			cardNavigatorOpen: true,
			boundScrollTop: 240.5,
			cardScrollTop: 480
		});

		const heading = document?.elements.find((element) => element.type === 'scene_heading');
		const action = document?.elements.find((element) => element.type === 'action');
		const dialogue = document?.elements.find((element) => element.type === 'dialogue');
		expect(heading?.sceneId).not.toBe('scene-1');
		expect(records.workspace?.activeSceneId).toBe(heading?.sceneId);
		expect(records.workspace?.activeElementId).toBe(action?.id);
		expect(records.workspace?.cardSegments[heading?.sceneId ?? 'missing']).toEqual([dialogue?.id]);
		const root = records.comments.find((comment) => comment.parentId === null);
		const reply = records.comments.find((comment) => comment.parentId !== null);
		expect(root?.elementId).toBe(action?.id);
		expect(reply?.threadId).toBe(root?.id);
		expect(reply?.parentId).toBe(root?.id);
	});

	it('preserves rich character and location records through copy import and re-export', async () => {
		const source = testBundle();
		source.entities.characters[0] = {
			...source.entities.characters[0],
			aliases: ['M', 'Maya V.'],
			description: 'A relentless investigator.',
			age: '34',
			personalityNotes: 'Observant; hides her impatience.',
			relationships: [
				{
					characterId: source.entities.characters[0].id,
					relationship: 'Protective of herself'
				}
			]
		};
		source.entities.locations[0] = {
			...source.entities.locations[0],
			description: 'A rain-soaked apartment above the old market.',
			notes: 'Keep the violet practical light in every return visit.'
		};

		const imported = await importCadenceBundle(source, 'copy');
		const records = await projectRecords(imported.project.id);
		const exported = await exportCadenceProject(imported.project.id);
		const reread = readCadenceArchive(await exported.blob.arrayBuffer()).bundle;
		const storedCharacter = records.entities?.characters[0];
		const storedLocation = records.entities?.locations[0];

		expect(storedCharacter).toBeDefined();
		if (!storedCharacter) throw new Error('Expected the copied character entity to be stored.');
		expect(storedCharacter).toMatchObject({
			aliases: ['M', 'Maya V.'],
			description: 'A relentless investigator.',
			age: '34',
			personalityNotes: 'Observant; hides her impatience.'
		});
		expect(storedCharacter?.relationships).toEqual([
			{
				characterId: storedCharacter.id,
				relationship: 'Protective of herself'
			}
		]);
		expect(storedLocation).toMatchObject({
			description: 'A rain-soaked apartment above the old market.',
			notes: 'Keep the violet practical light in every return visit.'
		});
		expect(exported.bundle.entities.characters).toEqual(records.entities?.characters);
		expect(exported.bundle.entities.locations).toEqual(records.entities?.locations);
		expect(reread.entities.characters).toEqual(exported.bundle.entities.characters);
		expect(reread.entities.locations).toEqual(exported.bundle.entities.locations);
	});

	it('requires a matching local project for replacement, then replaces all owned records', async () => {
		const source = testBundle();

		await expect(importCadenceBundle(source, 'replace')).rejects.toThrow(
			'The matching local project no longer exists. Import it as a copy.'
		);
		await expectDatabaseEmpty();

		const stale = await putStaleLocalProject(source.manifest.projectId);
		const result = await importCadenceBundle(source, 'replace');
		const records = await projectRecords(source.manifest.projectId);

		expect(result.mode).toBe('replace');
		expect(result.project.id).toBe(source.manifest.projectId);
		expect(result.project.documentId).toBe(source.screenplay.id);
		expect(records.documents).toHaveLength(1);
		expect(records.documents[0]?.document).toEqual(source.screenplay);
		expect(records.notes).toEqual([source.entities.projectNote]);
		expect(records.comments).toEqual(
			[...source.entities.comments].sort((a, b) => a.id.localeCompare(b.id))
		);
		expect(records.snapshots).toEqual(source.history.snapshots);
		expect(records.sessions).toEqual(source.history.writingSessions);
		expect(records.workspace).toEqual(result.workspace);
		expect(await getDb().documents.get(stale.document.id)).toBeUndefined();
		expect(await getDb().notes.get(stale.note.id)).toBeUndefined();
		expect(await getDb().comments.get(stale.comment.id)).toBeUndefined();
		expect(await getDb().snapshots.get(stale.snapshot.id)).toBeUndefined();
		expect(await getDb().sessions.get(stale.session.id)).toBeUndefined();
		expect(await getDb().entities.get(stale.entities.projectId)).toEqual({
			projectId: source.manifest.projectId,
			characters: source.entities.characters,
			locations: source.entities.locations,
			updatedAt: source.manifest.updatedAt
		});
	});

	it('preserves rich character and location records through replacement and re-export', async () => {
		const source = testBundle();
		source.entities.characters[0] = {
			...source.entities.characters[0],
			aliases: ['Maya Violet'],
			description: 'Carries the emotional spine of the story.',
			age: 'late 30s',
			personalityNotes: 'Dry humor under pressure.'
		};
		source.entities.locations[0] = {
			...source.entities.locations[0],
			description: 'A cramped flat looking over the wet city.',
			notes: 'Production note: practical rain outside the window.'
		};
		await putStaleLocalProject(source.manifest.projectId);

		await importCadenceBundle(source, 'replace');
		const records = await projectRecords(source.manifest.projectId);
		const exported = await exportCadenceProject(source.manifest.projectId);
		const reread = readCadenceArchive(await exported.blob.arrayBuffer()).bundle;

		expect(records.entities).toEqual({
			projectId: source.manifest.projectId,
			characters: source.entities.characters,
			locations: source.entities.locations,
			updatedAt: source.manifest.updatedAt
		});
		expect(exported.bundle.entities.characters).toEqual(source.entities.characters);
		expect(exported.bundle.entities.locations).toEqual(source.entities.locations);
		expect(reread.entities.characters).toEqual(source.entities.characters);
		expect(reread.entities.locations).toEqual(source.entities.locations);
	});

	it('validates cross-file references before replacement can mutate local data', async () => {
		const source = testBundle();
		await putStaleLocalProject(source.manifest.projectId);
		const before = await projectRecords(source.manifest.projectId);
		const broken = structuredClone(source);
		broken.entities.projectNote!.projectId = 'another-project';

		try {
			await importCadenceBundle(broken, 'replace');
			expect.unreachable('Expected invalid cross-file references to be rejected');
		} catch (error) {
			expect(error).toBeInstanceOf(CadenceFileError);
			expect((error as CadenceFileError).code).toBe('broken_reference');
		}
		expect(await projectRecords(source.manifest.projectId)).toEqual(before);
	});

	it('rolls back every write for failed copy and replace transactions', async () => {
		const source = testBundle();
		const db = getDb();
		const copyFailure = vi
			.spyOn(db.sessions, 'bulkPut')
			.mockRejectedValueOnce(new Error('simulated IndexedDB failure'));

		await expect(importCadenceBundle(source, 'copy')).rejects.toThrow(
			'simulated IndexedDB failure'
		);
		copyFailure.mockRestore();
		await expectDatabaseEmpty();

		await putStaleLocalProject(source.manifest.projectId);
		const before = await projectRecords(source.manifest.projectId);
		const replaceFailure = vi
			.spyOn(db.sessions, 'bulkPut')
			.mockRejectedValueOnce(new Error('simulated IndexedDB failure'));

		await expect(importCadenceBundle(source, 'replace')).rejects.toThrow(
			'simulated IndexedDB failure'
		);
		replaceFailure.mockRestore();
		expect(await projectRecords(source.manifest.projectId)).toEqual(before);
	});

	it('preserves a staged local note when replacement later rolls back', async () => {
		const source = testBundle();
		const db = getDb();
		const stale = await putStaleLocalProject(source.manifest.projectId);
		stageNote(source.manifest.projectId, 'Latest inspector draft before replacement');
		const replaceFailure = vi
			.spyOn(db.sessions, 'bulkPut')
			.mockRejectedValueOnce(new Error('simulated IndexedDB failure'));

		await expect(importCadenceBundle(source, 'replace')).rejects.toThrow(
			'simulated IndexedDB failure'
		);
		replaceFailure.mockRestore();

		const records = await projectRecords(source.manifest.projectId);
		expect(records.project).toEqual(stale.project);
		expect(records.documents.map((record) => record.document)).toEqual([stale.document]);
		expect(records.notes).toHaveLength(1);
		expect(records.notes[0]).toMatchObject({
			id: stale.note.id,
			projectId: source.manifest.projectId,
			body: 'Latest inspector draft before replacement'
		});
		expect(records.comments).toEqual([stale.comment]);
		expect(records.snapshots).toEqual([stale.snapshot]);
		expect(records.sessions).toEqual([stale.session]);
		expect(records.workspace).toEqual(stale.workspace);
		expect(records.entities).toEqual(stale.entities);
	});
});
