import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from './cadence-db';
import { commentsRepo, documentsRepo, projectsRepo } from './index';
import { ANNOTATION_COLORS, scriptCommentSchema } from '$lib/comments/types';
import { createAction, createSceneHeading, createScriptDocument } from '$lib/screenplay';
import { projectSchema, type Project } from '$lib/project/types';

/**
 * Annotations, against real IndexedDB.
 *
 * The migration is the risky half of this feature: schema version 7 adds a kind
 * to a table that already holds every comment a writer has ever left. What has
 * to hold is that those rows keep working - they parse, they read back as
 * notes, their threads survive, their resolutions survive, and their anchors
 * still point where they pointed.
 *
 * These run in the browser project so the storage is genuine. A mocked table
 * would prove the code compiles, not that a v6 row survives a v7 upgrade.
 */

const PROJECT_ID = 'project-annotations';
const DOCUMENT_ID = 'document-annotations';

function project(): Project {
	return projectSchema.parse({
		id: PROJECT_ID,
		title: 'Annotated',
		format: 'feature',
		status: 'draft',
		writingMode: 'bound',
		createdAt: '2026-08-01T10:00:00.000Z',
		updatedAt: '2026-08-01T10:00:00.000Z',
		lastOpenedAt: null,
		documentId: DOCUMENT_ID,
		pageCount: 1,
		estimatedRuntimeMinutes: 1
	});
}

const ELEMENT_ID = 'element-1';
const SCENE_ID = 'scene-1';

async function seed(): Promise<void> {
	const db = getDb();
	await db.comments.clear();
	await db.documents.clear();
	await db.projects.clear();

	await projectsRepo.saveProject(project());
	await documentsRepo.saveDocument(
		createScriptDocument({
			id: DOCUMENT_ID,
			projectId: PROJECT_ID,
			title: 'Annotated',
			elements: [
				// The heading is what makes SCENE_ID a real scene; anchoring to a
				// scene the document does not establish is correctly rejected.
				createSceneHeading({
					id: 'heading-1',
					position: 0,
					sceneId: SCENE_ID,
					text: 'INT. ROOM - NIGHT',
					metadata: { interiorExterior: 'INT.', location: 'ROOM', timeOfDay: 'NIGHT' }
				}),
				createAction({
					id: ELEMENT_ID,
					position: 1,
					sceneId: SCENE_ID,
					text: 'She crosses the room and opens the window.'
				})
			]
		})
	);
}

const AUTHOR = { authorId: 'author-1', authorName: 'Writer' };

beforeEach(seed);

describe('rows written before annotations existed', () => {
	/**
	 * A v6 comment, exactly as the previous version stored one: no kind, no
	 * colour, no label. This is the row the migration has to keep working.
	 */
	async function writeLegacyRow(overrides: Record<string, unknown> = {}): Promise<string> {
		const id = `legacy-${Math.random().toString(36).slice(2)}`;
		await getDb().comments.put({
			id,
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			sceneId: SCENE_ID,
			elementId: ELEMENT_ID,
			rangeStart: 4,
			rangeEnd: 11,
			body: 'This line needs work.',
			...AUTHOR,
			createdAt: '2026-08-01T11:00:00.000Z',
			updatedAt: '2026-08-01T11:00:00.000Z',
			status: 'open',
			resolvedAt: null,
			threadId: id,
			parentId: null,
			version: 1,
			...overrides
		} as never);
		return id;
	}

	it('parses without a kind and reads back as a note', async () => {
		const id = await writeLegacyRow();
		const [found] = await commentsRepo.listComments(PROJECT_ID);
		expect(found.id).toBe(id);
		expect(found.kind).toBe('note');
	});

	it('defaults colour and label rather than failing to parse', async () => {
		await writeLegacyRow();
		const [found] = await commentsRepo.listComments(PROJECT_ID);
		expect(found.color).toBeNull();
		expect(found.label).toBeNull();
	});

	it('keeps its anchors exactly where they were', async () => {
		await writeLegacyRow();
		const [found] = await commentsRepo.listComments(PROJECT_ID);
		expect(found.sceneId).toBe(SCENE_ID);
		expect(found.elementId).toBe(ELEMENT_ID);
		expect(found.rangeStart).toBe(4);
		expect(found.rangeEnd).toBe(11);
	});

	it('keeps a resolved comment resolved', async () => {
		await writeLegacyRow({ status: 'resolved', resolvedAt: '2026-08-02T09:00:00.000Z' });
		const [found] = await commentsRepo.listComments(PROJECT_ID);
		expect(found.status).toBe('resolved');
		expect(found.resolvedAt).toBe('2026-08-02T09:00:00.000Z');
	});

	it('keeps an unresolved comment unresolved', async () => {
		await writeLegacyRow();
		const [found] = await commentsRepo.listComments(PROJECT_ID);
		expect(found.status).toBe('open');
		expect(found.resolvedAt).toBeNull();
	});

	/** A legacy row must still be a legal note by the current schema. */
	it('satisfies the current schema unchanged', async () => {
		await writeLegacyRow();
		const stored = await getDb().comments.toArray();
		expect(() => scriptCommentSchema.parse(stored[0])).not.toThrow();
	});
});

describe('threads still work', () => {
	it('keeps a reply attached to its root', async () => {
		const root = await commentsRepo.createNote({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			sceneId: SCENE_ID,
			body: 'Is this beat earned?',
			...AUTHOR
		});
		const reply = await commentsRepo.createComment({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'Not yet.',
			parentId: root.id,
			...AUTHOR
		});

		const thread = await commentsRepo.listThread(PROJECT_ID, root.id);
		expect(thread.map((entry) => entry.id)).toContain(reply.id);
		expect(reply.threadId).toBe(root.threadId);
		// A reply inherits its parent's kind rather than becoming something else.
		expect(reply.kind).toBe('note');
	});

	it('resolves and reopens as before', async () => {
		const note = await commentsRepo.createNote({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'Check this against scene 12.',
			...AUTHOR
		});

		const resolved = await commentsRepo.resolveComment(PROJECT_ID, note.id);
		expect(resolved.status).toBe('resolved');
		expect(resolved.resolvedAt).not.toBeNull();

		const reopened = await commentsRepo.reopenComment(PROJECT_ID, note.id);
		expect(reopened.status).toBe('open');
		expect(reopened.resolvedAt).toBeNull();
	});
});

describe('highlights and bookmarks', () => {
	it('stores a highlight with its colour and anchor', async () => {
		const highlight = await commentsRepo.createHighlight({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			sceneId: SCENE_ID,
			elementId: ELEMENT_ID,
			rangeStart: 0,
			rangeEnd: 3,
			body: 'Too formal for her.',
			color: 'pink',
			...AUTHOR
		});

		expect(highlight.kind).toBe('highlight');
		expect(highlight.color).toBe('pink');
		expect(highlight.rangeStart).toBe(0);
	});

	it('stores a bookmark by its label', async () => {
		const bookmark = await commentsRepo.createBookmark({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			sceneId: SCENE_ID,
			body: 'Come back to this.',
			label: 'Rewrite the joke',
			...AUTHOR
		});

		expect(bookmark.kind).toBe('bookmark');
		expect(bookmark.label).toBe('Rewrite the joke');
	});

	/** The reason the kind is indexed: asking for one kind, not all of them. */
	it('lists each kind separately', async () => {
		await commentsRepo.createNote({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'A note.',
			...AUTHOR
		});
		await commentsRepo.createHighlight({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'A highlight.',
			color: 'yellow',
			...AUTHOR
		});
		await commentsRepo.createBookmark({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'A bookmark.',
			label: 'Here',
			...AUTHOR
		});

		expect(await commentsRepo.listAnnotations(PROJECT_ID, 'note')).toHaveLength(1);
		expect(await commentsRepo.listAnnotations(PROJECT_ID, 'highlight')).toHaveLength(1);
		expect(await commentsRepo.listAnnotations(PROJECT_ID, 'bookmark')).toHaveLength(1);
		// And all three are still one table.
		expect(await commentsRepo.listComments(PROJECT_ID)).toHaveLength(3);
	});

	it('recolours without disturbing the body or the version', async () => {
		const highlight = await commentsRepo.createHighlight({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'Continuity: her coat.',
			color: 'yellow',
			...AUTHOR
		});

		const updated = await commentsRepo.updateAnnotationMarking(PROJECT_ID, highlight.id, {
			color: 'orange'
		});
		expect(updated.color).toBe('orange');
		expect(updated.body).toBe('Continuity: her coat.');
		// Recolouring is not an edit to what the note says, so the version that
		// guards a discussion from being overwritten does not move.
		expect(updated.version).toBe(highlight.version);
	});

	it('offers a palette rather than arbitrary colour values', () => {
		expect(ANNOTATION_COLORS).toContain('indigo');
		expect(() =>
			scriptCommentSchema.parse({
				id: 'x',
				projectId: PROJECT_ID,
				documentId: DOCUMENT_ID,
				sceneId: null,
				elementId: null,
				rangeStart: null,
				rangeEnd: null,
				body: 'x',
				...AUTHOR,
				createdAt: '2026-08-01T11:00:00.000Z',
				updatedAt: '2026-08-01T11:00:00.000Z',
				kind: 'highlight',
				color: 'chartreuse',
				status: 'open',
				resolvedAt: null,
				threadId: 'x',
				parentId: null,
				version: 1
			})
		).toThrow();
	});
});

describe('one store, not three', () => {
	it('keeps every annotation in the comments table', async () => {
		await commentsRepo.createHighlight({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'h',
			color: 'green',
			...AUTHOR
		});
		await commentsRepo.createBookmark({
			projectId: PROJECT_ID,
			documentId: DOCUMENT_ID,
			body: 'b',
			label: 'B',
			...AUTHOR
		});

		const db = getDb();
		expect(await db.comments.count()).toBe(2);
		// No sibling stores appeared alongside it.
		expect(db.tables.map((table) => table.name)).not.toContain('highlights');
		expect(db.tables.map((table) => table.name)).not.toContain('bookmarks');
	});
});
