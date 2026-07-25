import { getDb } from '../cadence-db';
import {
	createDefaultWorkspaceRecord,
	workspaceRecordSchema,
	type WorkspaceRecord
} from '$lib/workspace/schema';
import type { WritingMode } from '$lib/project/types';

export async function getWorkspace(projectId: string): Promise<WorkspaceRecord | undefined> {
	const stored = await getDb().workspaces.get(projectId);
	if (!stored) return undefined;
	const parsed = workspaceRecordSchema.safeParse(stored);
	return parsed.success ? parsed.data : undefined;
}

export async function getOrCreateWorkspace(
	projectId: string,
	writingMode: WritingMode
): Promise<WorkspaceRecord> {
	const existing = await getWorkspace(projectId);
	if (existing) return existing;
	const created = createDefaultWorkspaceRecord(projectId, writingMode);
	await getDb().workspaces.put(created);
	return created;
}

export async function saveWorkspace(record: WorkspaceRecord): Promise<void> {
	await getDb().workspaces.put(workspaceRecordSchema.parse(record));
}

export async function deleteWorkspace(projectId: string): Promise<void> {
	await getDb().workspaces.delete(projectId);
}
