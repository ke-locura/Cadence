import type { AnnotationColor, AnnotationKind } from '$lib/comments/types';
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
import { generateId } from '$lib/util/id';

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
			kind: validated.kind,
			color: validated.color,
			label: validated.label,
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
	/** Omit for every annotation; pass one to list only notes, highlights or bookmarks. */
	kind?: AnnotationKind;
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
		.filter((comment) => options.kind === undefined || comment.kind === options.kind)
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

/*
 * The annotation surface.
 *
 * Thin wrappers rather than a second repository: highlights, bookmarks and
 * notes are one kind of row with one set of rules, and every one of these ends
 * up in `createComment` so the anchoring, the thread invariants and the
 * document check are applied once.
 */

/** Mark a passage. The body is the note a writer may attach to the mark. */
export async function createHighlight(
	input: Omit<CreateScriptCommentInput, 'kind'> & { color: AnnotationColor }
): Promise<ScriptComment> {
	return createComment({ ...input, kind: 'highlight' });
}

/** A place to come back to. The label is what the manager lists it by. */
export async function createBookmark(
	input: Omit<CreateScriptCommentInput, 'kind'> & { label: string }
): Promise<ScriptComment> {
	return createComment({ ...input, kind: 'bookmark' });
}

/** A note, which is what every comment written before annotations existed is. */
export async function createNote(
	input: Omit<CreateScriptCommentInput, 'kind'>
): Promise<ScriptComment> {
	return createComment({ ...input, kind: 'note' });
}

export async function listAnnotations(
	projectId: string,
	kind: AnnotationKind,
	options: Omit<ListCommentsOptions, 'kind'> = {}
): Promise<ScriptComment[]> {
	return listComments(projectId, { ...options, kind });
}

/**
 * Change the colour or the label without touching the body.
 *
 * Separate from `updateComment` because that one is about editing what a note
 * says, and carries the version check that protects a discussion from being
 * overwritten. Recolouring a highlight is not that.
 */
export async function updateAnnotationMarking(
	projectId: string,
	id: string,
	patch: { color?: AnnotationColor | null; label?: string | null }
): Promise<ScriptComment> {
	const db = getDb();
	return db.transaction('rw', db.comments, async () => {
		const existing = await requireProjectComment(db, projectId, id);
		const next = scriptCommentSchema.parse({
			...existing,
			color: patch.color === undefined ? existing.color : patch.color,
			label: patch.label === undefined ? existing.label : patch.label,
			updatedAt: currentIso()
		});
		await db.comments.put(next);
		return next;
	});
}
