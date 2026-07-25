import { getDb, type StoredDocument } from '../cadence-db';
import type { ScriptDocument } from '$lib/screenplay';
import type { Project } from '$lib/project/types';

export async function getDocument(id: string): Promise<ScriptDocument | undefined> {
	const stored = await getDb().documents.get(id);
	return stored?.document;
}

export async function getDocumentByProject(projectId: string): Promise<ScriptDocument | undefined> {
	const stored = await getDb().documents.where('projectId').equals(projectId).first();
	return stored?.document;
}

/** Persist the canonical document. Stored whole so recovery is a single read. */
export async function saveDocument(document: ScriptDocument): Promise<void> {
	const stored: StoredDocument = {
		id: document.id,
		projectId: document.projectId,
		document,
		updatedAt: document.updatedAt
	};
	await getDb().documents.put(stored);
}

/** Commit the canonical screenplay and its dashboard metadata together. */
export async function saveProjectAndDocument(
	project: Project,
	document: ScriptDocument
): Promise<void> {
	const db = getDb();
	const stored: StoredDocument = {
		id: document.id,
		projectId: document.projectId,
		document,
		updatedAt: document.updatedAt
	};
	await db.transaction('rw', [db.projects, db.documents], async () => {
		await db.documents.put(stored);
		await db.projects.put(project);
	});
}

export async function deleteDocument(id: string): Promise<void> {
	await getDb().documents.delete(id);
}
