import {
	getDb,
	type Snapshot,
	type StoredProjectEntities,
	type WritingSession
} from '$lib/db/cadence-db';
import { projectSchema, type Project, type ProjectNote } from '$lib/project/types';
import {
	collectCharacterUsage,
	computeDocumentStatistics,
	deriveSceneRanges,
	deriveLocations,
	scriptDocumentSchema,
	type Character,
	type Location,
	type ScriptDocument
} from '$lib/screenplay';
import { workspaceRecordSchema, type WorkspaceRecord } from '$lib/workspace/schema';
import { cancelPendingNoteWrites, flushStagedNote } from '$lib/db/repositories/notes';
import type { ScriptComment } from '$lib/comments/types';
import { buildCadenceProjectBlob } from './archive';
import { remapCadenceBundleAsCopy } from './remap';
import { validateCadenceBundle } from './validate';
import {
	cadenceArchiveBundleSchema,
	type CadenceArchiveBundle,
	type CadenceArchiveBundleInput,
	type CadenceWorkspace
} from './schemas';

export const CADENCE_APPLICATION_VERSION = '0.0.1';

export interface CadenceExportResult {
	bundle: CadenceArchiveBundle;
	blob: Blob;
	fileName: string;
}

export interface CadenceImportResult {
	project: Project;
	workspace: WorkspaceRecord;
	mode: 'copy' | 'replace';
}

function safeFileStem(title: string): string {
	return (
		title
			.trim()
			.replace(/[^\p{L}\p{N}._-]+/gu, '_')
			.replace(/^_+|_+$/gu, '') || 'screenplay'
	);
}

function charactersForArchive(
	document: ScriptDocument,
	stored: readonly Character[] = []
): Character[] {
	const cues = document.elements.filter((element) => element.type === 'character');
	const usage = collectCharacterUsage(document);
	const usageByName = new Map(usage.map((entry) => [entry.name, entry]));
	const byId = new Map<string, Character>();
	for (const cue of cues) {
		const id = cue.characterId ?? cue.id;
		if (byId.has(id)) continue;
		const name = cue.metadata.name.trim().toUpperCase() || cue.text.trim().toUpperCase();
		const first = usageByName.get(name);
		byId.set(id, {
			id,
			canonicalName: name || 'CHARACTER',
			aliases: [],
			description: null,
			age: null,
			personalityNotes: null,
			relationships: [],
			firstAppearanceSceneId: first?.firstSceneId ?? cue.sceneId,
			createdAt: cue.createdAt,
			updatedAt: cue.updatedAt
		});
	}
	const sceneIds = new Set(
		document.elements
			.filter((element) => element.type === 'scene_heading')
			.map((element) => element.sceneId ?? element.id)
	);
	const merged: Character[] = stored.map((character) => ({
		...character,
		aliases: [...character.aliases],
		relationships: character.relationships.map((relationship) => ({ ...relationship })),
		firstAppearanceSceneId:
			character.firstAppearanceSceneId && sceneIds.has(character.firstAppearanceSceneId)
				? character.firstAppearanceSceneId
				: null
	}));
	const mergedById = new Map(merged.map((character) => [character.id, character]));
	for (const projected of byId.values()) {
		const existing = mergedById.get(projected.id);
		if (existing) {
			existing.canonicalName = projected.canonicalName;
			existing.firstAppearanceSceneId = projected.firstAppearanceSceneId;
			existing.updatedAt = projected.updatedAt;
		} else {
			merged.push(projected);
			mergedById.set(projected.id, projected);
		}
	}
	return merged;
}

function locationsForArchive(
	document: ScriptDocument,
	stored: readonly Location[] = []
): Location[] {
	const merged: Location[] = stored.map((location) => ({ ...location }));
	const byName = new Map(merged.map((location) => [location.name.trim().toUpperCase(), location]));
	const usedIds = new Set(merged.map((location) => location.id));
	for (const [index, location] of deriveLocations(document).entries()) {
		const existing = byName.get(location.name.trim().toUpperCase());
		if (existing) {
			existing.usage = location.usage;
			existing.updatedAt = document.updatedAt;
			continue;
		}
		const baseId = `location-${index + 1}`;
		let id = baseId;
		let suffix = 2;
		while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
		usedIds.add(id);
		const projected: Location = {
			id,
			name: location.name,
			description: null,
			usage: location.usage,
			notes: null,
			createdAt: document.createdAt,
			updatedAt: document.updatedAt
		};
		merged.push(projected);
		byName.set(projected.name.trim().toUpperCase(), projected);
	}
	return merged;
}

function commentsForArchive(
	document: ScriptDocument,
	comments: readonly ScriptComment[]
): ScriptComment[] {
	const elements = new Map(document.elements.map((element) => [element.id, element]));
	const sceneByElement = new Map<string, string>();
	for (const scene of deriveSceneRanges(document)) {
		for (const element of scene.elements) sceneByElement.set(element.id, scene.id);
	}
	const sceneIds = new Set(deriveSceneRanges(document).map((scene) => scene.id));
	const byId = new Map(comments.map((comment) => [comment.id, comment]));
	return comments.map((comment) => {
		const root = byId.get(comment.threadId) ?? comment;
		const element = root.elementId ? elements.get(root.elementId) : undefined;
		const elementId = element ? element.id : null;
		const sceneId = element
			? (sceneByElement.get(element.id) ?? null)
			: root.sceneId && sceneIds.has(root.sceneId)
				? root.sceneId
				: null;
		const validRange =
			element &&
			root.rangeStart !== null &&
			root.rangeEnd !== null &&
			root.rangeEnd <= element.text.length;
		return {
			...comment,
			sceneId,
			elementId,
			rangeStart: validRange ? root.rangeStart : null,
			rangeEnd: validRange ? root.rangeEnd : null
		};
	});
}

type ArchiveInspector = CadenceWorkspace['activeInspector'];

/** Maps a workspace view onto the archive's fixed inspector vocabulary. */
function archiveInspectorFor(view: WorkspaceRecord['activeView']): ArchiveInspector {
	switch (view) {
		// Neither has an archive equivalent. Script has no inspector at all, and
		// Runtime is a read-only report, so it travels as its nearest sibling.
		case 'script':
			return 'outline';
		case 'runtime':
			return 'statistics';
		/*
		 * The story-graph panels have no word in the archive's vocabulary, and
		 * inventing one would make a .cadence file that older Cadence cannot read.
		 * The archive's job is to carry the screenplay safely between versions, so
		 * these travel as `outline` - the neutral structural view that every
		 * version has - and the project reopens there rather than failing to open.
		 * Which panel was showing is the least valuable thing in the file.
		 */
		case 'context':
		case 'props':
		case 'beats':
			return 'outline';
		default:
			return view;
	}
}

export function workspaceRecordToCadence(record: WorkspaceRecord): CadenceWorkspace {
	return {
		schemaVersion: 1,
		writingMode: record.writingMode,
		activeSceneId: record.activeSceneId,
		activeElementId: record.activeElementId,
		cursor: record.activeElementId
			? { elementId: record.activeElementId, offset: record.cursorOffset }
			: null,
		zoom: record.zoom,
		inspectorOpen: record.inspectorOpen,
		/**
		 * The archive's inspector enum is part of the published `.cadence` format,
		 * so it is not widened whenever a new panel is added: an archive carrying
		 * an unknown value would fail to open in any earlier build. Views without
		 * an archive equivalent fall back to their nearest sibling. Only a
		 * transient UI position is lost, and the project itself round-trips whole.
		 */
		activeInspector: archiveInspectorFor(record.activeView),
		sidebarCollapsed: false,
		cardSegments: Object.entries(record.cardSegments).map(([sceneId, breakBeforeElementIds]) => ({
			sceneId,
			breakBeforeElementIds: [...breakBeforeElementIds]
		})),
		cardStatusFilter: record.cardStatusFilter,
		cardDetailsOpen: record.cardDetailsOpen,
		cardNavigatorOpen: record.cardNavigatorOpen,
		boundScrollTop: record.boundScrollTop,
		cardScrollTop: record.cardScrollTop,
		collapsedSceneIds: [...record.collapsedSceneIds]
	};
}

export function cadenceWorkspaceToRecord(
	projectId: string,
	workspace: CadenceWorkspace,
	at = new Date().toISOString()
): WorkspaceRecord {
	return workspaceRecordSchema.parse({
		projectId,
		schemaVersion: 1,
		writingMode: workspace.writingMode,
		activeSceneId: workspace.activeSceneId,
		activeElementId: workspace.activeElementId,
		cursorOffset: workspace.cursor?.offset ?? 0,
		zoom: workspace.zoom,
		inspectorOpen: workspace.inspectorOpen,
		activeView: workspace.inspectorOpen ? workspace.activeInspector : 'script',
		cardSegments: Object.fromEntries(
			workspace.cardSegments.map((entry) => [entry.sceneId, [...entry.breakBeforeElementIds]])
		),
		cardStatusFilter: workspace.cardStatusFilter,
		cardDetailsOpen: workspace.cardDetailsOpen,
		cardNavigatorOpen: workspace.cardNavigatorOpen,
		boundScrollTop: workspace.boundScrollTop,
		cardScrollTop: workspace.cardScrollTop,
		collapsedSceneIds: [...workspace.collapsedSceneIds],
		updatedAt: at
	});
}

async function collectBundle(projectId: string): Promise<CadenceArchiveBundle> {
	const db = getDb();
	const data = await db.transaction(
		'r',
		[
			db.projects,
			db.documents,
			db.notes,
			db.comments,
			db.snapshots,
			db.sessions,
			db.workspaces,
			db.entities
		],
		async () => {
			const project = await db.projects.get(projectId);
			if (!project) throw new Error('The project could not be found for export.');
			const document =
				(await db.documents.get(project.documentId)) ??
				(await db.documents.where('projectId').equals(projectId).first());
			if (!document) throw new Error('The screenplay could not be found for export.');
			return {
				project: projectSchema.parse(project),
				document: scriptDocumentSchema.parse(document.document),
				note: (await db.notes.where('projectId').equals(projectId).first()) ?? null,
				comments: await db.comments.where('projectId').equals(projectId).toArray(),
				snapshots: await db.snapshots.where('projectId').equals(projectId).toArray(),
				sessions: await db.sessions.where('projectId').equals(projectId).toArray(),
				workspace: (await db.workspaces.get(projectId)) ?? {
					projectId,
					schemaVersion: 1,
					writingMode: project.writingMode,
					activeSceneId: null,
					activeElementId: null,
					cursorOffset: 0,
					zoom: 1,
					inspectorOpen: false,
					activeView: 'script',
					cardSegments: {},
					cardStatusFilter: null,
					cardDetailsOpen: false,
					cardNavigatorOpen: false,
					boundScrollTop: 0,
					cardScrollTop: 0,
					collapsedSceneIds: [],
					updatedAt: new Date().toISOString()
				},
				entities: await db.entities.get(projectId)
			};
		}
	);
	const workspace = workspaceRecordSchema.parse(data.workspace);
	const exportedAt = new Date().toISOString();
	const screenplay = { ...data.document, schemaVersion: 1 as const };
	const snapshots = data.snapshots.map((snapshot) => ({
		...snapshot,
		document: { ...snapshot.document, schemaVersion: 1 as const }
	}));
	return cadenceArchiveBundleSchema.parse({
		manifest: {
			format: 'cadence-project',
			formatVersion: 1,
			applicationVersion: CADENCE_APPLICATION_VERSION,
			projectId: data.project.id,
			projectType: 'screenplay',
			projectFormat: data.project.format,
			projectStatus: data.project.status,
			title: data.project.title,
			author: data.document.metadata.author,
			createdAt: data.project.createdAt,
			updatedAt: data.project.updatedAt,
			exportedAt,
			assets: []
		},
		screenplay,
		entities: {
			schemaVersion: 1,
			projectNote: data.note,
			comments: commentsForArchive(data.document, data.comments),
			characters: charactersForArchive(data.document, data.entities?.characters),
			locations: locationsForArchive(data.document, data.entities?.locations)
		},
		workspace: workspaceRecordToCadence(workspace),
		history: {
			schemaVersion: 1,
			snapshots,
			writingSessions: data.sessions
		}
	} satisfies CadenceArchiveBundleInput);
}

export async function exportCadenceProject(projectId: string): Promise<CadenceExportResult> {
	await flushStagedNote(projectId);
	const bundle = await collectBundle(projectId);
	return {
		bundle,
		blob: buildCadenceProjectBlob(bundle),
		fileName: `${safeFileStem(bundle.manifest.title)}.cadence`
	};
}

function projectFromBundle(bundle: CadenceArchiveBundle): Project {
	const stats = computeDocumentStatistics(bundle.screenplay);
	return projectSchema.parse({
		id: bundle.manifest.projectId,
		title: bundle.manifest.title,
		format: bundle.manifest.projectFormat,
		status: bundle.manifest.projectStatus,
		writingMode: bundle.workspace.writingMode,
		createdAt: bundle.manifest.createdAt,
		updatedAt: bundle.manifest.updatedAt,
		lastOpenedAt: new Date().toISOString(),
		documentId: bundle.screenplay.id,
		pageCount: stats.pages,
		estimatedRuntimeMinutes: stats.estimatedRuntimeMinutes
	});
}

async function writeBundleAtomically(
	bundle: CadenceArchiveBundle,
	mode: 'copy' | 'replace'
): Promise<CadenceImportResult> {
	const db = getDb();
	const project = projectFromBundle(bundle);
	const workspace = cadenceWorkspaceToRecord(project.id, bundle.workspace);
	if (mode === 'replace') {
		// Persist a mounted inspector draft before invalidating its queued writer. If the
		// archive transaction later fails, the writer's local note is still recoverable.
		await flushStagedNote(project.id);
		await cancelPendingNoteWrites(project.id);
	}
	await db.transaction(
		'rw',
		[
			db.projects,
			db.documents,
			db.notes,
			db.comments,
			db.snapshots,
			db.sessions,
			db.workspaces,
			db.entities
		],
		async () => {
			const conflicts = (record: { projectId: string } | undefined): boolean =>
				Boolean(record && (mode === 'copy' || record.projectId !== project.id));
			if (mode === 'copy' && (await db.projects.get(project.id))) {
				throw new Error('A generated project identifier already exists. Try the import again.');
			}
			if (conflicts(await db.documents.get(bundle.screenplay.id))) {
				throw new Error(
					'The project file reuses a screenplay identifier owned by another project.'
				);
			}
			if (
				bundle.entities.projectNote &&
				conflicts(await db.notes.get(bundle.entities.projectNote.id))
			) {
				throw new Error('The project file reuses a note identifier owned by another project.');
			}
			for (const comment of bundle.entities.comments) {
				if (conflicts(await db.comments.get(comment.id))) {
					throw new Error('The project file reuses a comment identifier owned by another project.');
				}
			}
			for (const snapshot of bundle.history.snapshots) {
				if (conflicts(await db.snapshots.get(snapshot.id))) {
					throw new Error('The project file reuses a history identifier owned by another project.');
				}
			}
			for (const writingSession of bundle.history.writingSessions) {
				if (conflicts(await db.sessions.get(writingSession.id))) {
					throw new Error(
						'The project file reuses a writing-session identifier owned by another project.'
					);
				}
			}
			if (mode === 'replace') {
				if (!(await db.projects.get(project.id))) {
					throw new Error('The matching local project no longer exists. Import it as a copy.');
				}
				await db.documents.where('projectId').equals(project.id).delete();
				await db.notes.where('projectId').equals(project.id).delete();
				await db.comments.where('projectId').equals(project.id).delete();
				await db.snapshots.where('projectId').equals(project.id).delete();
				await db.sessions.where('projectId').equals(project.id).delete();
				await db.entities.delete(project.id);
			}

			await db.documents.put({
				id: bundle.screenplay.id,
				projectId: project.id,
				document: bundle.screenplay,
				updatedAt: bundle.screenplay.updatedAt
			});
			await db.projects.put(project);
			await db.workspaces.put(workspace);
			await db.entities.put({
				projectId: project.id,
				characters: bundle.entities.characters,
				locations: bundle.entities.locations,
				updatedAt: bundle.manifest.updatedAt
			} satisfies StoredProjectEntities);
			if (bundle.entities.projectNote)
				await db.notes.put(bundle.entities.projectNote as ProjectNote);
			if (bundle.entities.comments.length > 0) {
				await db.comments.bulkPut(bundle.entities.comments as ScriptComment[]);
			}
			if (bundle.history.snapshots.length > 0) {
				await db.snapshots.bulkPut(bundle.history.snapshots as Snapshot[]);
			}
			if (bundle.history.writingSessions.length > 0) {
				await db.sessions.bulkPut(bundle.history.writingSessions as WritingSession[]);
			}
		}
	);
	return { project, workspace, mode };
}

export async function matchingLocalProjectExists(projectId: string): Promise<boolean> {
	return Boolean(await getDb().projects.get(projectId));
}

export async function importCadenceBundle(
	input: CadenceArchiveBundle,
	mode: 'copy' | 'replace' = 'copy'
): Promise<CadenceImportResult> {
	const bundle =
		mode === 'copy' ? remapCadenceBundleAsCopy(input).bundle : validateCadenceBundle(input).bundle;
	return writeBundleAtomically(bundle, mode);
}
