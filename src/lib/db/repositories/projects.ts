import type { UpdateSpec } from 'dexie';
import { getDb } from '../cadence-db';
import type { Project } from '$lib/project/types';
import type { CraftStatePatch } from '$lib/craft/state.svelte';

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

/**
 * Record that the writer opened this project to work on it.
 *
 * A session is an opening, not an elapsed hour. Second Draft means the writer
 * came back to the pages, and a writer who finished a draft in one long night
 * and never reopened it has a first draft however many hours are on the clock.
 * Returns the new count so a caller can assess without re-reading the row.
 */
export async function startProjectSession(id: string): Promise<number> {
	const db = getDb();
	return db.transaction('rw', db.projects, async () => {
		const project = await db.projects.get(id);
		if (!project) return 0;
		const sessionCount = (project.sessionCount ?? 0) + 1;
		await db.projects.update(id, { sessionCount, lastOpenedAt: new Date().toISOString() });
		return sessionCount;
	});
}

/**
 * Persist the production journey.
 *
 * Deliberately leaves `updatedAt` alone. Reaching a stage is something the
 * screenplay did, not an edit the writer made, and promoting a project up the
 * "last edited" order because Cadence noticed something would be the software
 * taking credit for the work.
 */
export async function saveCraftState(id: string, patch: CraftStatePatch): Promise<void> {
	// Dexie's `UpdateSpec` is a mapped type over key *paths* (`stageHistory.0`,
	// `stageHistory.${number}`), which no plain interface satisfies. The cast is
	// to that shape only; `CraftStatePatch` still constrains every caller, and
	// each of its fields is a real `Project` field of the declared type.
	await getDb().projects.update(id, patch as UpdateSpec<Project>);
}

export async function setInsightsEnabled(id: string, enableInsights: boolean): Promise<void> {
	await getDb().projects.update(id, { enableInsights });
}

export async function setProjectFilmographyEntry(
	id: string,
	filmographyEntryId: number | null
): Promise<void> {
	await getDb().projects.update(id, { filmographyEntryId });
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
