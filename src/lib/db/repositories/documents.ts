import { getDb, type StoredDocument } from '../cadence-db';
import { scriptDocumentSchema, type ScriptDocument } from '$lib/screenplay';
import type { Project } from '$lib/project/types';

export async function getDocument(id: string): Promise<ScriptDocument | undefined> {
	const stored = await getDb().documents.get(id);
	return stored?.document;
}

export async function getDocumentByProject(projectId: string): Promise<ScriptDocument | undefined> {
	const stored = await getDb().documents.where('projectId').equals(projectId).first();
	return stored?.document;
}

/**
 * Write the canonical screenplay.
 *
 * The document is parsed on the way in, which validates it and - just as
 * importantly - produces plain objects. A `ScriptDocument` read out of Svelte
 * state is a deep proxy, and IndexedDB cannot structured-clone a proxy: it
 * throws `DataCloneError` and the write is lost. Parsing here means no caller
 * can hit that by handing over something reactive.
 *
 * `saveProjectAndDocument` deliberately does not parse: it is the autosave path
 * and its caller has already parsed, so a second deep clone per keystroke-
 * triggered save would be paid for nothing.
 */
export async function saveDocument(document: ScriptDocument): Promise<void> {
	const parsed = scriptDocumentSchema.parse(document);
	const stored: StoredDocument = {
		id: parsed.id,
		projectId: parsed.projectId,
		document: parsed,
		updatedAt: parsed.updatedAt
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
