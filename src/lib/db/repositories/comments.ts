import { getDb, type CadenceDatabase } from '../cadence-db';
import {
	createScriptCommentInputSchema,
	scriptCommentSchema,
	updateScriptCommentInputSchema,
	type CreateScriptCommentInput,
	type ScriptComment,
	type ScriptCommentStatus,
	type UpdateScriptCommentInput,
	type ValidatedCreateScriptCommentInput
} from '$lib/comments/types';
import type { ScriptDocument, ScreenplayElement } from '$lib/screenplay';

function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `comment-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function currentIso(): string {
	return new Date().toISOString();
}

function sceneIdForElement(element: ScreenplayElement): string | null {
	return element.sceneId ?? (element.type === 'scene_heading' ? element.id : null);
}

function findElement(document: ScriptDocument, elementId: string): ScreenplayElement {
	const element = document.elements.find((candidate) => candidate.id === elementId);
	if (!element) throw new Error('The screenplay block for this comment could not be found.');
	return element;
}

function validateScene(document: ScriptDocument, sceneId: string): void {
	const exists = document.elements.some(
		(element) => element.type === 'scene_heading' && (element.sceneId ?? element.id) === sceneId
	);
	if (!exists) throw new Error('The screenplay scene for this comment could not be found.');
}

function assertVersion(comment: ScriptComment, expectedVersion?: number): void {
	if (expectedVersion !== undefined && comment.version !== expectedVersion) {
		throw new Error('This comment changed since it was loaded. Refresh comments and try again.');
	}
}

async function requireProjectComment(
	db: CadenceDatabase,
	projectId: string,
	id: string
): Promise<ScriptComment> {
	const stored = await db.comments.get(id);
	if (!stored || stored.projectId !== projectId) throw new Error('Comment could not be found.');
	return scriptCommentSchema.parse(stored);
}

function canonicalizeAnchor(
	document: ScriptDocument,
	input: ValidatedCreateScriptCommentInput,
	parent: ScriptComment | null
): Pick<ScriptComment, 'sceneId' | 'elementId' | 'rangeStart' | 'rangeEnd'> {
	if (parent) {
		const suppliedAnchor = [input.sceneId, input.elementId, input.rangeStart, input.rangeEnd];
		const parentAnchor = [parent.sceneId, parent.elementId, parent.rangeStart, parent.rangeEnd];
		for (let index = 0; index < suppliedAnchor.length; index += 1) {
			if (suppliedAnchor[index] !== null && suppliedAnchor[index] !== parentAnchor[index]) {
				throw new Error('Replies must use the same screenplay anchor as their parent comment.');
			}
		}
		return {
			sceneId: parent.sceneId,
			elementId: parent.elementId,
			rangeStart: parent.rangeStart,
			rangeEnd: parent.rangeEnd
		};
	}

	let sceneId = input.sceneId;
	let element: ScreenplayElement | null = null;
	if (input.elementId !== null) {
		element = findElement(document, input.elementId);
		const elementSceneId = sceneIdForElement(element);
		if (sceneId !== null && sceneId !== elementSceneId) {
			throw new Error('The comment scene does not match its screenplay block.');
		}
		sceneId = elementSceneId;
	}
	if (sceneId !== null) validateScene(document, sceneId);
	if (element && input.rangeEnd !== null && input.rangeEnd > element.text.length) {
		throw new Error('The comment range extends beyond its screenplay block.');
	}

	return {
		sceneId,
		elementId: input.elementId,
		rangeStart: input.rangeStart,
		rangeEnd: input.rangeEnd
	};
}

export async function createComment(input: CreateScriptCommentInput): Promise<ScriptComment> {
	const validated = createScriptCommentInputSchema.parse(input);
	const db = getDb();
	return db.transaction('rw', db.comments, db.documents, async () => {
		const storedDocument = await db.documents.get(validated.documentId);
		if (!storedDocument || storedDocument.projectId !== validated.projectId) {
			throw new Error('The screenplay for this project could not be found.');
		}

		let parent: ScriptComment | null = null;
		if (validated.parentId !== null) {
			parent = await requireProjectComment(db, validated.projectId, validated.parentId);
			if (parent.documentId !== validated.documentId) {
				throw new Error('Replies must belong to the same screenplay as their parent comment.');
			}
		}

		const anchor = canonicalizeAnchor(storedDocument.document, validated, parent);
		const now = currentIso();
		const id = generateId();
		const comment = scriptCommentSchema.parse({
			id,
			projectId: validated.projectId,
			documentId: validated.documentId,
			...anchor,
			body: validated.body,
			authorId: validated.authorId,
			authorName: validated.authorName,
			createdAt: now,
			updatedAt: now,
			status: 'open',
			resolvedAt: null,
			threadId: parent?.threadId ?? id,
			parentId: validated.parentId,
			version: 1
		});
		await db.comments.add(comment);
		return comment;
	});
}

export interface ListCommentsOptions {
	documentId?: string;
	status?: ScriptCommentStatus;
	/** Omit to include every level; pass null for thread roots only. */
	parentId?: string | null;
}

export async function listComments(
	projectId: string,
	options: ListCommentsOptions = {}
): Promise<ScriptComment[]> {
	const stored = await getDb().comments.where('projectId').equals(projectId).toArray();
	return stored
		.map((comment) => scriptCommentSchema.parse(comment))
		.filter(
			(comment) => options.documentId === undefined || comment.documentId === options.documentId
		)
		.filter((comment) => options.status === undefined || comment.status === options.status)
		.filter((comment) => options.parentId === undefined || comment.parentId === options.parentId)
		.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function listThread(projectId: string, rootId: string): Promise<ScriptComment[]> {
	const comments = await listComments(projectId);
	return comments
		.filter((comment) => comment.threadId === rootId)
		.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export async function getComment(
	projectId: string,
	id: string
): Promise<ScriptComment | undefined> {
	const comment = await getDb().comments.get(id);
	if (!comment || comment.projectId !== projectId) return undefined;
	return scriptCommentSchema.parse(comment);
}

export async function updateComment(
	projectId: string,
	id: string,
	input: UpdateScriptCommentInput
): Promise<ScriptComment> {
	const validated = updateScriptCommentInputSchema.parse(input);
	const db = getDb();
	return db.transaction('rw', db.comments, async () => {
		const comment = await requireProjectComment(db, projectId, id);
		assertVersion(comment, validated.expectedVersion);
		const updated = scriptCommentSchema.parse({
			...comment,
			body: validated.body,
			updatedAt: currentIso(),
			version: comment.version + 1
		});
		await db.comments.put(updated);
		return updated;
	});
}

async function setCommentStatus(
	projectId: string,
	id: string,
	status: ScriptCommentStatus,
	expectedVersion?: number
): Promise<ScriptComment> {
	const db = getDb();
	return db.transaction('rw', db.comments, async () => {
		const comment = await requireProjectComment(db, projectId, id);
		assertVersion(comment, expectedVersion);
		if (comment.status === status) return comment;
		const now = currentIso();
		const updated = scriptCommentSchema.parse({
			...comment,
			status,
			resolvedAt: status === 'resolved' ? now : null,
			updatedAt: now,
			version: comment.version + 1
		});
		await db.comments.put(updated);
		return updated;
	});
}

export function resolveComment(
	projectId: string,
	id: string,
	expectedVersion?: number
): Promise<ScriptComment> {
	return setCommentStatus(projectId, id, 'resolved', expectedVersion);
}

export function reopenComment(
	projectId: string,
	id: string,
	expectedVersion?: number
): Promise<ScriptComment> {
	return setCommentStatus(projectId, id, 'open', expectedVersion);
}

/** Delete a comment and every nested reply in its local thread. */
export async function deleteComment(projectId: string, id: string): Promise<number> {
	const db = getDb();
	return db.transaction('rw', db.comments, async () => {
		await requireProjectComment(db, projectId, id);
		const projectComments = await db.comments.where('projectId').equals(projectId).toArray();
		const ids = new Set([id]);
		let changed = true;
		while (changed) {
			changed = false;
			for (const comment of projectComments) {
				if (comment.parentId && ids.has(comment.parentId) && !ids.has(comment.id)) {
					ids.add(comment.id);
					changed = true;
				}
			}
		}
		await db.comments.bulkDelete([...ids]);
		return ids.size;
	});
}
