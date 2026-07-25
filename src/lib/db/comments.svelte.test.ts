import { beforeEach, describe, expect, it } from 'vitest';
import { commentsRepo, documentsRepo, getDb, projectsRepo } from './index';
import { createProjectFromTemplate } from '$lib/stores/project-store';
import { createAction, createSceneHeading, type ScriptDocument } from '$lib/screenplay';
import type { Project } from '$lib/project/types';

async function clearDb(): Promise<void> {
	const db = getDb();
	await db.comments.clear();
	await db.projects.clear();
	await db.documents.clear();
	await db.snapshots.clear();
	await db.sessions.clear();
	await db.notes.clear();
}

beforeEach(clearDb);

async function createAnchoredProject(
	title: string
): Promise<{ project: Project; document: ScriptDocument; sceneId: string; elementId: string }> {
	const project = await createProjectFromTemplate({ title, format: 'blank' });
	const original = await documentsRepo.getDocument(project.documentId);
	if (!original) throw new Error('Test document was not created.');
	const sceneId = `${project.id}-scene`;
	const elementId = `${project.id}-action`;
	const now = new Date().toISOString();
	const document: ScriptDocument = {
		...original,
		revision: original.revision + 1,
		updatedAt: now,
		elements: [
			createSceneHeading({
				id: `${project.id}-heading`,
				position: 0,
				sceneId,
				text: 'INT. WRITERS ROOM - NIGHT'
			}),
			createAction({
				id: elementId,
				position: 1,
				sceneId,
				text: 'Pages cover the long table.'
			})
		]
	};
	await documentsRepo.saveDocument(document);
	return { project, document, sceneId, elementId };
}

describe('local screenplay comments', () => {
	it('keeps reads and mutations isolated to the owning project', async () => {
		const first = await createAnchoredProject('First project');
		const second = await createAnchoredProject('Second project');
		const comment = await commentsRepo.createComment({
			projectId: first.project.id,
			documentId: first.document.id,
			sceneId: first.sceneId,
			elementId: first.elementId,
			body: 'Tighten this image.',
			authorId: 'local-writer',
			authorName: 'Avery Stone'
		});

		expect(await commentsRepo.listComments(first.project.id)).toHaveLength(1);
		expect(await commentsRepo.listComments(second.project.id)).toHaveLength(0);
		expect(await commentsRepo.getComment(second.project.id, comment.id)).toBeUndefined();
		await expect(commentsRepo.resolveComment(second.project.id, comment.id)).rejects.toThrow(
			'Comment could not be found.'
		);
		await expect(commentsRepo.deleteComment(second.project.id, comment.id)).rejects.toThrow(
			'Comment could not be found.'
		);
		expect(await commentsRepo.getComment(first.project.id, comment.id)).toBeDefined();
	});

	it('resolves, filters, and reopens comments with versioned status changes', async () => {
		const { project, document, sceneId, elementId } = await createAnchoredProject('Status');
		const comment = await commentsRepo.createComment({
			projectId: project.id,
			documentId: document.id,
			sceneId,
			elementId,
			body: 'Check the rhythm.',
			authorId: 'local-writer',
			authorName: 'Local writer'
		});

		const resolved = await commentsRepo.resolveComment(project.id, comment.id, comment.version);
		expect(resolved.status).toBe('resolved');
		expect(resolved.resolvedAt).not.toBeNull();
		expect(resolved.version).toBe(2);
		expect(await commentsRepo.listComments(project.id, { status: 'open' })).toHaveLength(0);
		expect(await commentsRepo.listComments(project.id, { status: 'resolved' })).toHaveLength(1);

		await expect(commentsRepo.reopenComment(project.id, comment.id, 1)).rejects.toThrow(
			'This comment changed since it was loaded.'
		);
		const reopened = await commentsRepo.reopenComment(project.id, comment.id, resolved.version);
		expect(reopened.status).toBe('open');
		expect(reopened.resolvedAt).toBeNull();
		expect(reopened.version).toBe(3);
	});

	it('updates comment bodies with optimistic version checks', async () => {
		const { project, document, elementId } = await createAnchoredProject('Update body');
		const comment = await commentsRepo.createComment({
			projectId: project.id,
			documentId: document.id,
			elementId,
			body: 'First pass.',
			authorId: 'local-writer',
			authorName: 'Local writer'
		});

		const updated = await commentsRepo.updateComment(project.id, comment.id, {
			body: 'Sharper second pass.',
			expectedVersion: comment.version
		});
		expect(updated.body).toBe('Sharper second pass.');
		expect(updated.version).toBe(2);
		await expect(
			commentsRepo.updateComment(project.id, comment.id, {
				body: 'Stale edit.',
				expectedVersion: comment.version
			})
		).rejects.toThrow('This comment changed since it was loaded.');
	});

	it('validates anchors, range bounds, and document ownership before writing', async () => {
		const first = await createAnchoredProject('Anchors');
		const second = await createAnchoredProject('Other anchors');

		await expect(
			commentsRepo.createComment({
				projectId: second.project.id,
				documentId: first.document.id,
				elementId: first.elementId,
				body: 'Wrong project.',
				authorId: 'local-writer',
				authorName: 'Local writer'
			})
		).rejects.toThrow('The screenplay for this project could not be found.');

		await expect(
			commentsRepo.createComment({
				projectId: first.project.id,
				documentId: first.document.id,
				elementId: first.elementId,
				rangeStart: 0,
				rangeEnd: 100,
				body: 'Out of bounds.',
				authorId: 'local-writer',
				authorName: 'Local writer'
			})
		).rejects.toThrow('The comment range extends beyond its screenplay block.');
		expect(await getDb().comments.count()).toBe(0);
	});

	it('inherits anchors for replies and deletes the complete nested branch', async () => {
		const { project, document, sceneId, elementId } = await createAnchoredProject('Thread');
		const root = await commentsRepo.createComment({
			projectId: project.id,
			documentId: document.id,
			sceneId,
			elementId,
			body: 'Could this land earlier?',
			authorId: 'local-writer',
			authorName: 'Local writer'
		});
		const reply = await commentsRepo.createComment({
			projectId: project.id,
			documentId: document.id,
			parentId: root.id,
			body: 'Try it before the reveal.',
			authorId: 'local-writer',
			authorName: 'Local writer'
		});

		expect(reply.threadId).toBe(root.id);
		expect(reply.sceneId).toBe(root.sceneId);
		expect(reply.elementId).toBe(root.elementId);
		expect((await commentsRepo.listThread(project.id, root.id)).map((item) => item.id)).toEqual([
			root.id,
			reply.id
		]);

		expect(await commentsRepo.deleteComment(project.id, root.id)).toBe(2);
		expect(await commentsRepo.listComments(project.id)).toHaveLength(0);
	});

	it('retains comments when their screenplay anchor is later removed', async () => {
		const { project, document, sceneId, elementId } =
			await createAnchoredProject('Detached anchor');
		const comment = await commentsRepo.createComment({
			projectId: project.id,
			documentId: document.id,
			sceneId,
			elementId,
			body: 'Keep this feedback recoverable.',
			authorId: 'local-writer',
			authorName: 'Local writer'
		});
		await documentsRepo.saveDocument({
			...document,
			revision: document.revision + 1,
			updatedAt: new Date().toISOString(),
			elements: document.elements.filter((element) => element.id !== elementId)
		});

		const stored = await commentsRepo.getComment(project.id, comment.id);
		expect(stored?.elementId).toBe(elementId);
		expect(stored?.body).toBe('Keep this feedback recoverable.');
	});

	it('cascades comments when their project is deleted', async () => {
		const { project, document, elementId } = await createAnchoredProject('Delete project');
		await commentsRepo.createComment({
			projectId: project.id,
			documentId: document.id,
			elementId,
			body: 'This should leave with the project.',
			authorId: 'local-writer',
			authorName: 'Local writer'
		});

		await projectsRepo.deleteProject(project.id);
		expect(await getDb().comments.where('projectId').equals(project.id).count()).toBe(0);
	});
});
