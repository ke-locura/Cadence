import { getDb } from '../cadence-db';
import { scriptDocumentSchema, type ScriptDocument } from '$lib/screenplay';
import {
	storyBranchSchema,
	mergeScenes,
	type MergeResult,
	type StoryBranch
} from '$lib/story/branches';
import { generateId } from '$lib/util/id';

/**
 * Branch storage.
 *
 * A branch holds a whole alternate screenplay in its own row. That is more
 * bytes than a diff would be, and it is the right trade: a branch that stored
 * only its differences would have to be reconstructed against a main draft that
 * has since moved, and reconstruction is exactly where a version control system
 * gets to lose someone's work. A whole document is always openable on its own.
 *
 * The canonical document is never written by anything in this file. Merging
 * into the main draft goes through the editor session, which owns that row.
 */

function nowIso(): string {
	return new Date().toISOString();
}

export interface CreateBranchInput {
	projectId: string;
	name: string;
	description?: string;
	/** The document to fork. Usually the main draft as it currently stands. */
	source: ScriptDocument;
	parentBranchId?: string | null;
	baseSceneId?: string | null;
}

export async function createBranch(input: CreateBranchInput): Promise<StoryBranch> {
	const timestamp = nowIso();
	const source = scriptDocumentSchema.parse(input.source);
	const branch = storyBranchSchema.parse({
		id: generateId(),
		projectId: input.projectId,
		name: input.name,
		description: input.description ?? '',
		parentBranchId: input.parentBranchId ?? null,
		baseSceneId: input.baseSceneId ?? null,
		baseRevision: source.revision,
		// The fork keeps every element identity, so annotations, beats and
		// dependencies anchored to a scene still resolve inside the branch.
		document: source,
		createdAt: timestamp,
		updatedAt: timestamp,
		lastOpenedAt: null
	});
	await getDb().branches.add(branch);
	return branch;
}

export async function getBranch(id: string): Promise<StoryBranch | undefined> {
	const stored = await getDb().branches.get(id);
	return stored ? storyBranchSchema.parse(stored) : undefined;
}

export async function listBranches(projectId: string): Promise<StoryBranch[]> {
	const stored = await getDb().branches.where('projectId').equals(projectId).toArray();
	return stored
		.map((branch) => storyBranchSchema.parse(branch))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Save a branch's screenplay. This is the branch equivalent of autosave. */
export async function saveBranchDocument(
	id: string,
	document: ScriptDocument
): Promise<StoryBranch> {
	const db = getDb();
	return db.transaction('rw', db.branches, async () => {
		const existing = await getBranch(id);
		if (!existing) throw new Error('That branch could not be found.');
		const next = storyBranchSchema.parse({
			...existing,
			document: scriptDocumentSchema.parse(document),
			updatedAt: nowIso()
		});
		await db.branches.put(next);
		return next;
	});
}

export async function renameBranch(id: string, name: string): Promise<StoryBranch> {
	const db = getDb();
	return db.transaction('rw', db.branches, async () => {
		const existing = await getBranch(id);
		if (!existing) throw new Error('That branch could not be found.');
		const next = storyBranchSchema.parse({ ...existing, name, updatedAt: nowIso() });
		await db.branches.put(next);
		return next;
	});
}

export async function touchBranchOpened(id: string): Promise<void> {
	const db = getDb();
	await db.transaction('rw', db.branches, async () => {
		const existing = await getBranch(id);
		if (!existing) return;
		await db.branches.put(storyBranchSchema.parse({ ...existing, lastOpenedAt: nowIso() }));
	});
}

/**
 * Delete a branch.
 *
 * The only destructive operation in the branch system, and it takes a whole
 * alternate draft with it, so callers confirm first. Nothing else - merging,
 * cherry-picking, comparing - removes anything.
 */
export async function deleteBranch(id: string): Promise<void> {
	await getDb().branches.delete(id);
}

/**
 * Copy scenes from one branch into another, leaving the source untouched.
 *
 * Returns the merged document without storing it when `apply` is false, which
 * is how the preview works: the writer sees exactly the document they would
 * get before agreeing to it.
 */
export async function mergeIntoBranch(
	targetBranchId: string,
	source: ScriptDocument,
	sceneIds: readonly string[],
	apply = true
): Promise<MergeResult> {
	const target = await getBranch(targetBranchId);
	if (!target) throw new Error('That branch could not be found.');
	const result = mergeScenes(target.document, source, sceneIds);
	if (apply) await saveBranchDocument(targetBranchId, result.document);
	return result;
}
