/**
 * Regression tests for whole-document import.
 *
 * An import replaces every element in the screenplay, so the recovery snapshot
 * taken beforehand is the writer's only way back. These tests pin that ordering:
 * no snapshot, no import.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '$lib/db/cadence-db';
import { documentsRepo, snapshotsRepo } from '$lib/db';
import { createProjectFromTemplate } from '$lib/stores/project-store';
import { EditorSession } from '$lib/stores/editor-store.svelte';
import { serializeInterchange } from '$lib/screenplay/interchange';
import { shortScreenplay } from '$lib/screenplay';

async function clearDb(): Promise<void> {
	const db = getDb();
	await db.projects.clear();
	await db.documents.clear();
	await db.snapshots.clear();
	await db.sessions.clear();
	await db.workspaces.clear();
}

async function openSession(title: string): Promise<EditorSession> {
	const project = await createProjectFromTemplate({ title, format: 'blank' });
	const document = await documentsRepo.getDocument(project.documentId);
	if (!document) throw new Error('fixture document missing');
	return new EditorSession(project, document);
}

beforeEach(clearDb);

describe('interchange import', () => {
	it('takes a named recovery snapshot before replacing the screenplay', async () => {
		const session = await openSession('Import');
		const fountain = await serializeInterchange('fountain', shortScreenplay);

		const result = await session.importInterchange('fountain', fountain, 'draft.fountain');

		expect(result.ok).toBe(true);
		const snapshots = await snapshotsRepo.listSnapshots(session.document.id);
		const safety = snapshots.find((snapshot) => snapshot.label?.startsWith('Before import - '));
		expect(safety).toBeDefined();
		expect(safety?.kind).toBe('manual');
	});

	it('keeps the pre-import screenplay recoverable from that snapshot', async () => {
		const session = await openSession('Recoverable');
		session.updateTitle('Original words');
		await session.saveNow();
		const originalElementIds = session.document.elements.map((element) => element.id);

		const fountain = await serializeInterchange('fountain', shortScreenplay);
		await session.importInterchange('fountain', fountain, 'draft.fountain');

		const snapshots = await snapshotsRepo.listSnapshots(session.document.id);
		const safety = snapshots.find((snapshot) => snapshot.label?.startsWith('Before import - '));
		expect(safety).toBeDefined();
		expect(safety?.document.elements.map((element) => element.id)).toEqual(originalElementIds);
	});

	it('leaves the screenplay untouched when the file cannot be parsed', async () => {
		const session = await openSession('Bad file');
		const before = session.document;

		const result = await session.importInterchange('fountain', '   ', 'empty.fountain');

		expect(result.ok).toBe(false);
		expect(session.document).toBe(before);
		expect(await snapshotsRepo.listSnapshots(session.document.id)).toHaveLength(0);
	});

	it('abandons the import when the recovery snapshot cannot be saved', async () => {
		const session = await openSession('Snapshot failure');
		const before = session.document;
		const fountain = await serializeInterchange('fountain', shortScreenplay);
		// Fail the underlying snapshot write: ESM namespaces cannot be spied on in
		// browser mode, so the repository's own table is stubbed instead.
		vi.spyOn(getDb().snapshots, 'add').mockRejectedValue(new Error('disk full'));

		const result = await session.importInterchange('fountain', fountain, 'draft.fountain');

		expect(result.ok).toBe(false);
		expect(session.document).toBe(before);
		vi.restoreAllMocks();
	});

	it('preserves document and project identity across an import', async () => {
		const session = await openSession('Identity');
		const documentId = session.document.id;
		const projectId = session.project.id;
		const createdAt = session.document.createdAt;
		const fdx = await serializeInterchange('fdx', shortScreenplay);

		const result = await session.importInterchange('fdx', fdx, 'draft.fdx');

		expect(result.ok).toBe(true);
		expect(session.document.id).toBe(documentId);
		expect(session.document.projectId).toBe(projectId);
		expect(session.document.createdAt).toBe(createdAt);
		expect(session.document.title).toBe(session.project.title);
	});

	it('advances the revision so the import is persisted as a new version', async () => {
		const session = await openSession('Revision');
		const fountain = await serializeInterchange('fountain', shortScreenplay);
		const revisionBefore = session.document.revision;

		await session.importInterchange('fountain', fountain, 'draft.fountain');
		await session.saveNow();

		expect(session.document.revision).toBeGreaterThan(revisionBefore);
		const stored = await documentsRepo.getDocument(session.document.id);
		expect(stored?.revision).toBe(session.document.revision);
	});

	it('refuses to import into a disposed session', async () => {
		const session = await openSession('Disposed');
		const fountain = await serializeInterchange('fountain', shortScreenplay);
		await session.dispose();

		expect((await session.importInterchange('fountain', fountain, 'draft.fountain')).ok).toBe(
			false
		);
	});
});
