import Dexie, { type EntityTable } from 'dexie';
import { z } from 'zod';
import {
	scriptDocumentSchema,
	type Character,
	type Location,
	type ScriptDocument
} from '$lib/screenplay';
import { revisionColorSchema } from '$lib/screenplay/revision-colors';
import { scriptCommentSchema, type ScriptComment } from '$lib/comments/types';
import {
	projectSchema,
	projectNoteSchema,
	type Project,
	type ProjectNote
} from '$lib/project/types';
import { workspaceRecordSchema, type WorkspaceRecord } from '$lib/workspace/schema';
import { filmographyEntrySchema, type FilmographyEntry } from '$lib/craft/filmography';
import { beatSchema, storyThreadSchema, type Beat, type StoryThread } from '$lib/beats/types';
import {
	loreFactSchema,
	propSchema,
	sceneStateFactSchema,
	storyDependencySchema,
	type LoreFact,
	type Prop,
	type SceneStateFact,
	type StoryDependency
} from '$lib/story/types';
import { storyBranchSchema, type StoryBranch } from '$lib/story/branches';

const isoDatetime = z.iso.datetime();

export const SNAPSHOT_KINDS = ['auto', 'manual'] as const;
export type SnapshotKind = (typeof SNAPSHOT_KINDS)[number];

export const snapshotSchema = z.object({
	id: z.string().min(1),
	documentId: z.string().min(1),
	projectId: z.string().min(1),
	revision: z.number().int().positive(),
	kind: z.enum(SNAPSHOT_KINDS),
	label: z.string().nullable(),
	// Optional so snapshots written before named-draft colors remain readable.
	revisionColor: revisionColorSchema.nullable().optional(),
	createdAt: isoDatetime,
	wordCount: z.number().int().nonnegative(),
	pageCount: z.number().int().nonnegative(),
	document: scriptDocumentSchema
});

export type Snapshot = z.infer<typeof snapshotSchema>;

export const writingSessionSchema = z.object({
	id: z.string().min(1),
	projectId: z.string().min(1),
	startedAt: isoDatetime,
	endedAt: isoDatetime.nullable(),
	activeMs: z.number().int().nonnegative(),
	wordsAdded: z.number().int().nonnegative(),
	wordsRemoved: z.number().int().nonnegative(),
	scenesEdited: z.number().int().nonnegative(),
	pageCountStart: z.number().int().nonnegative().default(0),
	pageCountEnd: z.number().int().nonnegative().default(0)
});

export type WritingSession = z.infer<typeof writingSessionSchema>;

export interface StoredDocument {
	id: string;
	projectId: string;
	document: ScriptDocument;
	updatedAt: string;
}

export interface StoredProjectEntities {
	projectId: string;
	characters: Character[];
	locations: Location[];
	updatedAt: string;
}

/**
 * IndexedDB schema for Cadence. The canonical screenplay document is stored
 * whole; snapshots keep historical copies; sessions and notes are independent
 * local records. The interfaces are intentionally thin so a cloud sync layer
 * can wrap them later.
 */
export class CadenceDatabase extends Dexie {
	projects!: EntityTable<Project, 'id'>;
	documents!: EntityTable<StoredDocument, 'id'>;
	snapshots!: EntityTable<Snapshot, 'id'>;
	sessions!: EntityTable<WritingSession, 'id'>;
	notes!: EntityTable<ProjectNote, 'id'>;
	comments!: EntityTable<ScriptComment, 'id'>;
	workspaces!: EntityTable<WorkspaceRecord, 'projectId'>;
	entities!: EntityTable<StoredProjectEntities, 'projectId'>;
	filmography!: EntityTable<FilmographyEntry, 'id'>;
	beats!: EntityTable<Beat, 'id'>;
	threads!: EntityTable<StoryThread, 'id'>;
	props!: EntityTable<Prop, 'id'>;
	dependencies!: EntityTable<StoryDependency, 'id'>;
	lore!: EntityTable<LoreFact, 'id'>;
	sceneStates!: EntityTable<SceneStateFact, 'id'>;
	branches!: EntityTable<StoryBranch, 'id'>;

	constructor() {
		super('cadence');
		this.version(1).stores({
			projects: 'id, updatedAt, status',
			documents: 'id, projectId',
			snapshots: 'id, documentId, projectId, createdAt',
			sessions: 'id, projectId, startedAt',
			notes: 'id, projectId'
		});
		this.version(2).stores({
			projects: 'id, updatedAt, status',
			documents: 'id, projectId',
			snapshots: 'id, documentId, projectId, createdAt',
			sessions: 'id, projectId, startedAt',
			notes: 'id, projectId',
			comments:
				'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, [projectId+status], [projectId+documentId], [threadId+createdAt]'
		});
		this.version(3).stores({
			projects: 'id, updatedAt, status',
			documents: 'id, projectId',
			snapshots: 'id, documentId, projectId, createdAt',
			sessions: 'id, projectId, startedAt',
			notes: 'id, projectId',
			comments:
				'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, [projectId+status], [projectId+documentId], [threadId+createdAt]',
			workspaces: 'projectId, updatedAt'
		});
		this.version(4).stores({
			projects: 'id, updatedAt, status',
			documents: 'id, projectId',
			snapshots: 'id, documentId, projectId, createdAt',
			sessions: 'id, projectId, startedAt',
			notes: 'id, projectId',
			comments:
				'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, [projectId+status], [projectId+documentId], [threadId+createdAt]',
			workspaces: 'projectId, updatedAt',
			entities: 'projectId, updatedAt'
		});
		// v5 adds the projectType discriminator. `projectSchema` defaults it to
		// 'screenplay', so reads already work without this migration; the upgrade
		// exists so the value is physically stored and therefore indexable, which
		// the projects library needs to filter by writing type.
		//
		// Every row that predates this version is a screenplay: the product had
		// no other project type, so the backfill is a statement of fact rather
		// than a guess. It is additive and idempotent.
		this.version(5)
			.stores({
				projects: 'id, updatedAt, status, projectType',
				documents: 'id, projectId',
				snapshots: 'id, documentId, projectId, createdAt',
				sessions: 'id, projectId, startedAt',
				notes: 'id, projectId',
				comments:
					'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, [projectId+status], [projectId+documentId], [threadId+createdAt]',
				workspaces: 'projectId, updatedAt',
				entities: 'projectId, updatedAt'
			})
			.upgrade(async (transaction) => {
				await transaction
					.table('projects')
					.toCollection()
					.modify((project: { projectType?: string; description?: string }) => {
						project.projectType ??= 'screenplay';
						project.description ??= '';
					});
			});
		// v6 adds the production journey and the filmography shelf.
		//
		// `projectSchema` defaults all nine craft fields, so reads already work
		// without this migration. The backfill exists so the values are physically
		// stored and `productionStage` is therefore indexable, which the journey
		// needs in order to query by stage.
		//
		// Every backfilled value is the same as the schema default, deliberately:
		// a row that predates the craft layer has not been assessed, and seeding
		// it at `concept` with an empty log is a statement of fact rather than a
		// guess. The craft layer reads an empty `craftLog` as "never assessed" and
		// seeds that project silently, which is what stops a finished ninety-page
		// screenplay from announcing four milestones the first time it is opened
		// after this ships. The migration is additive and idempotent.
		//
		// Filmography is a separate table rather than a project field because an
		// entry outlives the project: `deleteProject` clears the eight project
		// tables and deliberately leaves the filmography row alone, and manual
		// entries never had a project behind them at all.
		this.version(6)
			.stores({
				projects: 'id, updatedAt, status, projectType, productionStage',
				documents: 'id, projectId',
				snapshots: 'id, documentId, projectId, createdAt',
				sessions: 'id, projectId, startedAt',
				notes: 'id, projectId',
				comments:
					'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, [projectId+status], [projectId+documentId], [threadId+createdAt]',
				workspaces: 'projectId, updatedAt',
				entities: 'projectId, updatedAt',
				filmography: '++id, projectId, completedAt, sortOrder'
			})
			.upgrade(async (transaction) => {
				await transaction
					.table('projects')
					.toCollection()
					.modify((project: Partial<Project>) => {
						project.productionStage ??= 'concept';
						project.stageHistory ??= [];
						project.craftLog ??= [];
						project.sessionCount ??= 0;
						project.draftBaseline ??= null;
						project.isLocked ??= false;
						project.isCompleted ??= false;
						project.enableInsights ??= false;
						project.filmographyEntryId ??= null;
					});
			});
		/*
		 * v7 gives annotations a kind.
		 *
		 * Highlights and bookmarks are the same object as a note - an anchored span
		 * with a colour and sometimes words - so they share this table rather than
		 * getting stores of their own. Three copies of the anchoring and threading
		 * rules would eventually disagree about what a valid anchor is.
		 *
		 * `scriptCommentSchema` defaults `kind` to 'note', so reads already work
		 * without this migration; the backfill exists so the value is physically
		 * stored and therefore indexable, which is what lets the highlight manager
		 * ask for one kind without walking every comment in the project.
		 *
		 * Every row that predates this version is a note: the product had no other
		 * kind of annotation, so the backfill is a statement of fact. Additive and
		 * idempotent, and versions 1 to 6 are untouched.
		 */
		this.version(7)
			.stores({
				projects: 'id, updatedAt, status, projectType, productionStage',
				documents: 'id, projectId',
				snapshots: 'id, documentId, projectId, createdAt',
				sessions: 'id, projectId, startedAt',
				notes: 'id, projectId',
				comments:
					'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, kind, [projectId+status], [projectId+documentId], [projectId+kind], [threadId+createdAt]',
				workspaces: 'projectId, updatedAt',
				entities: 'projectId, updatedAt',
				filmography: '++id, projectId, completedAt, sortOrder'
			})
			.upgrade(async (transaction) => {
				await transaction
					.table('comments')
					.toCollection()
					.modify((comment: Partial<ScriptComment>) => {
						comment.kind ??= 'note';
						comment.color ??= null;
						comment.label ??= null;
					});
			});
		/*
		 * v8 adds beats and story threads.
		 *
		 * A beat is a separate entity from an annotation rather than another
		 * `kind` on the comments table, because the two have opposite lifetimes.
		 * An annotation is a mark on the screenplay and cannot outlive the passage
		 * it marks; a beat is an idea that usually exists before there is a scene
		 * and must survive that scene being cut.
		 *
		 * `sceneId` is indexed so the outline can ask which beats belong to a
		 * scene without walking the project, and `archivedAt` so the board can
		 * exclude what has been put away. Purely additive: no existing table is
		 * touched and there is nothing to backfill, since no project has beats yet.
		 */
		this.version(8).stores({
			projects: 'id, updatedAt, status, projectType, productionStage',
			documents: 'id, projectId',
			snapshots: 'id, documentId, projectId, createdAt',
			sessions: 'id, projectId, startedAt',
			notes: 'id, projectId',
			comments:
				'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, kind, [projectId+status], [projectId+documentId], [projectId+kind], [threadId+createdAt]',
			workspaces: 'projectId, updatedAt',
			entities: 'projectId, updatedAt',
			filmography: '++id, projectId, completedAt, sortOrder',
			beats: 'id, projectId, sceneId, status, archivedAt, [projectId+status], [projectId+sceneId]',
			threads: 'id, projectId'
		});
		/*
		 * v9 adds the story graph: props, dependencies, lore, declared scene state
		 * and narrative branches.
		 *
		 * Five tables rather than one graph table, deliberately. A single edge table
		 * would have made every one of these queryable only by walking it, and it
		 * would have put a prop's description and a branch's whole screenplay in the
		 * same row shape. These are different kinds of fact with different lifetimes,
		 * and they are indexed by the questions the product actually asks: a prop by
		 * project, a dependency by either end, lore by subject, state by scene.
		 *
		 * Nothing here duplicates an existing entity. Scenes stay derived from the
		 * canonical document, characters and locations stay derived from elements,
		 * beats and threads stay in their own tables, annotations stay in comments.
		 * These tables hold only the facts that had nowhere else to live.
		 *
		 * Branches are a whole `ScriptDocument` per row and never touch the canonical
		 * document. That is what makes branching non-destructive: the main draft is
		 * the same row it has always been, and an experiment cannot corrupt it.
		 *
		 * Purely additive. No existing table is touched and there is nothing to
		 * backfill, because no project has any of this yet.
		 */
		this.version(9).stores({
			projects: 'id, updatedAt, status, projectType, productionStage',
			documents: 'id, projectId',
			snapshots: 'id, documentId, projectId, createdAt',
			sessions: 'id, projectId, startedAt',
			notes: 'id, projectId',
			comments:
				'id, projectId, documentId, threadId, sceneId, elementId, status, parentId, createdAt, kind, [projectId+status], [projectId+documentId], [projectId+kind], [threadId+createdAt]',
			workspaces: 'projectId, updatedAt',
			entities: 'projectId, updatedAt',
			filmography: '++id, projectId, completedAt, sortOrder',
			beats: 'id, projectId, sceneId, status, archivedAt, [projectId+status], [projectId+sceneId]',
			threads: 'id, projectId',
			props: 'id, projectId, name, [projectId+name]',
			dependencies: 'id, projectId, kind, status, [projectId+kind], [projectId+status]',
			lore: 'id, projectId',
			sceneStates: 'id, projectId, sceneId, [projectId+sceneId]',
			branches: 'id, projectId, parentBranchId, updatedAt, [projectId+updatedAt]'
		});
	}
}

let instance: CadenceDatabase | null = null;

/** Lazily construct the database so it is only touched in the browser. */
export function getDb(): CadenceDatabase {
	if (!instance) instance = new CadenceDatabase();
	return instance;
}

export const validators = {
	projectSchema,
	projectNoteSchema,
	snapshotSchema,
	writingSessionSchema,
	scriptCommentSchema,
	workspaceRecordSchema,
	filmographyEntrySchema,
	beatSchema,
	storyThreadSchema,
	propSchema,
	storyDependencySchema,
	loreFactSchema,
	sceneStateFactSchema,
	storyBranchSchema
};
