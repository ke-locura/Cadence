import { getDb } from '../cadence-db';
import type { Project } from '$lib/project/types';

export async function listProjects(): Promise<Project[]> {
	const projects = await getDb().projects.toArray();
	return projects.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export async function getProject(id: string): Promise<Project | undefined> {
	return getDb().projects.get(id);
}

export async function saveProject(project: Project): Promise<void> {
	await getDb().projects.put(project);
}

export async function deleteProject(id: string): Promise<void> {
	const db = getDb();
	await db.transaction(
		'rw',
		[
			db.projects,
			db.documents,
			db.snapshots,
			db.sessions,
			db.notes,
			db.comments,
			db.workspaces,
			db.entities
		],
		async () => {
			await db.projects.delete(id);
			await db.documents.where('projectId').equals(id).delete();
			await db.snapshots.where('projectId').equals(id).delete();
			await db.sessions.where('projectId').equals(id).delete();
			await db.notes.where('projectId').equals(id).delete();
			await db.comments.where('projectId').equals(id).delete();
			await db.workspaces.delete(id);
			await db.entities.delete(id);
		}
	);
}

export async function touchProjectOpened(id: string, at = new Date().toISOString()): Promise<void> {
	await getDb().projects.update(id, { lastOpenedAt: at });
}

/*
 * Library lifecycle. Each helper patches exactly one timestamp axis and leaves
 * `updatedAt` alone: pinning or shelving a project is not an edit to the work,
 * and must not promote it in the "last edited" order.
 */

export async function setProjectPinned(
	id: string,
	pinned: boolean,
	at = new Date().toISOString()
): Promise<void> {
	await getDb().projects.update(id, { pinnedAt: pinned ? at : null });
}

export async function setProjectArchived(
	id: string,
	archived: boolean,
	at = new Date().toISOString()
): Promise<void> {
	await getDb().projects.update(id, { archivedAt: archived ? at : null });
}

/** Reversible removal. All project data stays exactly where it is. */
export async function moveProjectToTrash(id: string, at = new Date().toISOString()): Promise<void> {
	await getDb().projects.update(id, { trashedAt: at });
}

/** Puts the project back on whichever shelf it was trashed from. */
export async function restoreProjectFromTrash(id: string): Promise<void> {
	await getDb().projects.update(id, { trashedAt: null });
}
