import { getDb } from '../cadence-db';
import type { ProjectNote } from '$lib/project/types';

const stagedNotes = new Map<string, string>();
const writeEpochs = new Map<string, number>();
const writeQueues = new Map<string, Promise<ProjectNote | undefined>>();

function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `note-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

/** Project notes are stored one record per project, keyed by project id. */
export async function getNote(projectId: string): Promise<ProjectNote | undefined> {
	return getDb().notes.where('projectId').equals(projectId).first();
}

export function saveNote(projectId: string, body: string): Promise<ProjectNote | undefined> {
	const epoch = writeEpochs.get(projectId) ?? 0;
	const previous = writeQueues.get(projectId) ?? Promise.resolve(undefined);
	const pending = previous
		.catch(() => undefined)
		.then(async () => {
			if ((writeEpochs.get(projectId) ?? 0) !== epoch) return undefined;
			const existing = await getNote(projectId);
			if ((writeEpochs.get(projectId) ?? 0) !== epoch) return undefined;
			const note: ProjectNote = {
				id: existing?.id ?? generateId(),
				projectId,
				body,
				updatedAt: new Date().toISOString()
			};
			await getDb().notes.put(note);
			if (stagedNotes.get(projectId) === body) stagedNotes.delete(projectId);
			return note;
		});
	writeQueues.set(projectId, pending);
	void pending
		.finally(() => {
			if (writeQueues.get(projectId) === pending) writeQueues.delete(projectId);
		})
		.catch(() => undefined);
	return pending;
}

/** Register a debounced UI draft immediately so exports can flush it safely. */
export function stageNote(projectId: string, body: string): void {
	stagedNotes.set(projectId, body);
}

export async function flushStagedNote(projectId: string): Promise<ProjectNote | undefined> {
	const body = stagedNotes.get(projectId);
	if (body !== undefined) return saveNote(projectId, body);
	await writeQueues.get(projectId)?.catch(() => undefined);
	return getNote(projectId);
}

/** Invalidate queued UI writes before deleting or atomically replacing a project. */
export async function cancelPendingNoteWrites(projectId: string): Promise<void> {
	stagedNotes.delete(projectId);
	writeEpochs.set(projectId, (writeEpochs.get(projectId) ?? 0) + 1);
	await writeQueues.get(projectId)?.catch(() => undefined);
	writeQueues.delete(projectId);
}
