import { documentsRepo, getDb, projectsRepo, snapshotsRepo } from '$lib/db';
import { getTemplate } from '$lib/data/project-templates';
import { projects as sampleProjects, type Project as SampleProject } from '$lib/data/projects';
import {
	createTitlePageField,
	reindexPositions,
	scriptDocumentSchema,
	type ScriptDocument
} from '$lib/screenplay';
import {
	createProjectInputSchema,
	PROJECT_FORMATS,
	PROJECT_TITLE_MAX_LENGTH,
	projectSchema,
	type Project,
	type ProjectFormat,
	type ProjectStatus
} from '$lib/project/types';
import { createDefaultWorkspaceRecord } from '$lib/workspace/schema';

function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

export interface CreateProjectInput {
	title: string;
	author?: string;
	format: ProjectFormat;
	status?: ProjectStatus;
}

function withCreationMetadata(
	document: ScriptDocument,
	title: string,
	authorInput: string | undefined
): ScriptDocument {
	const author = authorInput?.trim() || null;
	const elements = [...document.elements];

	if (author) {
		const authorIndex = elements.findIndex(
			(element) => element.type === 'title_page_field' && element.metadata.field === 'author'
		);
		if (authorIndex >= 0) {
			elements[authorIndex] = { ...elements[authorIndex], text: author };
		} else {
			const lastTitleFieldIndex = elements.findLastIndex(
				(element) => element.type === 'title_page_field'
			);
			const titlePageFields =
				lastTitleFieldIndex >= 0
					? [createTitlePageField({ text: author, metadata: { field: 'author' } })]
					: [
							createTitlePageField({ text: title, metadata: { field: 'title' } }),
							createTitlePageField({ text: 'Written by', metadata: { field: 'credit' } }),
							createTitlePageField({ text: author, metadata: { field: 'author' } })
						];
			elements.splice(lastTitleFieldIndex + 1, 0, ...titlePageFields);
		}
	}

	return {
		...document,
		elements: reindexPositions(elements),
		metadata: { ...document.metadata, author }
	};
}

/** Create and persist a new project together with its starter document. */
export async function createProjectWithDocument(input: CreateProjectInput): Promise<Project> {
	const parsedInput = createProjectInputSchema.safeParse(input);
	if (!parsedInput.success) {
		throw new Error(
			parsedInput.error.issues[0]?.message ?? 'Check the project details and try again.'
		);
	}
	const validInput = parsedInput.data;
	const template = getTemplate(validInput.format);
	const now = new Date().toISOString();
	const projectId = generateId();
	const documentId = generateId();
	const document = scriptDocumentSchema.parse(
		withCreationMetadata(
			template.build({ projectId, documentId, title: validInput.title }),
			validInput.title,
			validInput.author
		)
	);

	const project = projectSchema.parse({
		id: projectId,
		title: validInput.title,
		format: validInput.format,
		status: validInput.status ?? template.defaultStatus,
		writingMode: validInput.writingMode,
		createdAt: now,
		updatedAt: now,
		lastOpenedAt: now,
		documentId,
		pageCount: 0,
		estimatedRuntimeMinutes: 0
	});
	const workspace = createDefaultWorkspaceRecord(project.id, project.writingMode, now);

	const db = getDb();
	await db.transaction('rw', db.projects, db.documents, db.workspaces, async () => {
		await db.documents.add({
			id: document.id,
			projectId: document.projectId,
			document,
			updatedAt: document.updatedAt
		});
		await db.projects.add(project);
		await db.workspaces.add(workspace);
	});
	return project;
}

/** Backwards-compatible name used by existing integrations. */
export const createProjectFromTemplate = createProjectWithDocument;

function defaultDuplicateTitle(title: string): string {
	const suffix = ' Copy';
	return `${title.slice(0, PROJECT_TITLE_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
}

function remappedReference(
	value: string | null,
	identityMap: ReadonlyMap<string, string>,
	referenceMap: Map<string, string>
): string | null {
	if (value === null) return null;
	const existing = referenceMap.get(value);
	if (existing) return existing;
	const remapped = identityMap.get(value) ?? generateId();
	referenceMap.set(value, remapped);
	return remapped;
}

/**
 * Duplicate a persisted project and screenplay without sharing any mutable
 * project, document, element, scene, character or dual-dialogue identity.
 */
export async function duplicateProjectWithDocument(
	sourceProjectId: string,
	title?: string
): Promise<Project> {
	const sourceProject = await projectsRepo.getProject(sourceProjectId);
	if (!sourceProject) throw new Error('The project to duplicate could not be found.');

	const storedDocument =
		(await documentsRepo.getDocument(sourceProject.documentId)) ??
		(await documentsRepo.getDocumentByProject(sourceProject.id));
	if (!storedDocument) throw new Error('The screenplay to duplicate could not be found.');
	const sourceDocument = scriptDocumentSchema.parse(storedDocument);
	const sourceEntities = await getDb().entities.get(sourceProject.id);

	const requestedTitle = title === undefined ? defaultDuplicateTitle(sourceProject.title) : title;
	const parsedInput = createProjectInputSchema.safeParse({
		title: requestedTitle,
		format: sourceProject.format,
		status: sourceProject.status,
		writingMode: sourceProject.writingMode
	});
	if (!parsedInput.success) {
		throw new Error(
			parsedInput.error.issues[0]?.message ?? 'Check the duplicated project title and try again.'
		);
	}

	const now = new Date().toISOString();
	const projectId = generateId();
	const documentId = generateId();
	const elementIds = new Map(sourceDocument.elements.map((element) => [element.id, generateId()]));
	const sceneIds = new Map<string, string>();
	const characterIds = new Map<string, string>();
	const dualDialogueGroupIds = new Map<string, string>();

	const elements = sourceDocument.elements.map((element) => {
		const metadata =
			element.type === 'dialogue'
				? {
						...element.metadata,
						dualDialogueGroupId: remappedReference(
							element.metadata.dualDialogueGroupId,
							new Map(),
							dualDialogueGroupIds
						)
					}
				: 'metadata' in element
					? { ...element.metadata }
					: undefined;
		const text =
			element.type === 'title_page_field' && element.metadata.field === 'title'
				? parsedInput.data.title
				: element.text;
		return {
			...element,
			...(metadata ? { metadata } : {}),
			id: elementIds.get(element.id)!,
			text,
			sceneId: remappedReference(element.sceneId, elementIds, sceneIds),
			characterId: remappedReference(element.characterId, elementIds, characterIds),
			formatting: { ...element.formatting },
			createdAt: now,
			updatedAt: now,
			revision: 1
		};
	});

	const document = scriptDocumentSchema.parse({
		...sourceDocument,
		id: documentId,
		projectId,
		title: parsedInput.data.title,
		revision: 1,
		elements,
		createdAt: now,
		updatedAt: now,
		metadata: { ...sourceDocument.metadata }
	});
	const project = projectSchema.parse({
		...sourceProject,
		id: projectId,
		title: parsedInput.data.title,
		documentId,
		createdAt: now,
		updatedAt: now,
		lastOpenedAt: now
	});
	const workspace = createDefaultWorkspaceRecord(project.id, project.writingMode, now);
	const entityRecord = sourceEntities
		? {
				projectId,
				characters: sourceEntities.characters.map((character) => ({
					...character,
					id: remappedReference(character.id, elementIds, characterIds)!,
					aliases: [...character.aliases],
					firstAppearanceSceneId: remappedReference(
						character.firstAppearanceSceneId,
						elementIds,
						sceneIds
					),
					relationships: character.relationships.map((relationship) => ({
						...relationship,
						characterId: remappedReference(relationship.characterId, elementIds, characterIds)!
					})),
					createdAt: now,
					updatedAt: now
				})),
				locations: sourceEntities.locations.map((location) => ({
					...location,
					id: generateId(),
					createdAt: now,
					updatedAt: now
				})),
				updatedAt: now
			}
		: null;

	const db = getDb();
	await db.transaction('rw', db.projects, db.documents, db.workspaces, db.entities, async () => {
		await db.documents.add({
			id: document.id,
			projectId: document.projectId,
			document,
			updatedAt: document.updatedAt
		});
		await db.projects.add(project);
		await db.workspaces.add(workspace);
		if (entityRecord) await db.entities.add(entityRecord);
	});
	return project;
}

const SAMPLE_FORMAT: Record<string, ProjectFormat> = {
	Feature: 'feature',
	'Short Film': 'short_film',
	'TV Pilot': 'tv_episode',
	'Limited Series': 'tv_episode'
};

const SAMPLE_STATUS: Record<string, ProjectStatus> = {
	draft: 'draft',
	'in-revision': 'in-revision',
	complete: 'complete'
};

/** Seed a canonical project and document for one of the dashboard samples. */
async function seedSampleProject(
	sample: SampleProject
): Promise<{ project: Project; document: ScriptDocument }> {
	const format = SAMPLE_FORMAT[sample.format] ?? 'feature';
	const now = new Date().toISOString();
	const documentId = generateId();
	const document = getTemplate(format).build({
		projectId: sample.id,
		documentId,
		title: sample.title
	});
	const project: Project = {
		id: sample.id,
		title: sample.title,
		format,
		status: SAMPLE_STATUS[sample.status] ?? 'draft',
		writingMode: 'bound',
		createdAt: sample.updatedAt,
		updatedAt: sample.updatedAt,
		lastOpenedAt: now,
		documentId,
		pageCount: sample.pageCount,
		estimatedRuntimeMinutes: Number.parseInt(sample.estimatedRuntime, 10) || 0
	};
	await documentsRepo.saveDocument(document);
	await projectsRepo.saveProject(project);
	return { project, document };
}

export type WorkspaceLoad =
	| { ok: true; project: Project; document: ScriptDocument; recovered: boolean }
	| { ok: false; error: string };

const unsupportedProjectMessage =
	'This saved project uses a writing format that is not available in screenplay-only Cadence. Its local data has been left untouched.';
const invalidProjectMessage =
	'This saved project record is not compatible with this version of Cadence. Its local data has been left untouched.';

function projectReadError(raw: unknown): string {
	if (typeof raw !== 'object' || raw === null || !('format' in raw)) return invalidProjectMessage;
	const format = Reflect.get(raw, 'format');
	if (
		typeof format === 'string' &&
		!PROJECT_FORMATS.some((supportedFormat) => supportedFormat === format)
	) {
		return unsupportedProjectMessage;
	}
	return invalidProjectMessage;
}

async function recoverDocumentFromSnapshot(project: Project): Promise<ScriptDocument | undefined> {
	const snapshots = await snapshotsRepo.listSnapshots(project.documentId);
	for (const snapshot of snapshots) {
		const parsed = scriptDocumentSchema.safeParse(snapshot.document);
		if (!parsed.success || parsed.data.projectId !== project.id) continue;
		const recovered = scriptDocumentSchema.parse({
			...parsed.data,
			id: project.documentId,
			projectId: project.id,
			title: project.title,
			revision: parsed.data.revision + 1,
			updatedAt: new Date().toISOString()
		});
		await documentsRepo.saveDocument(recovered);
		return recovered;
	}
	return undefined;
}

/**
 * Resolve the data for the editor route. Missing dashboard-sample projects are
 * seeded on first open so the editor always has a real, local document.
 */
export async function loadWorkspaceData(projectId: string): Promise<WorkspaceLoad> {
	try {
		const storedProject = await projectsRepo.getProject(projectId);
		let project: Project;
		let document: ScriptDocument | undefined;

		if (!storedProject) {
			const sample = sampleProjects.find((candidate) => candidate.id === projectId);
			if (!sample) {
				return { ok: false, error: 'This project could not be found on this device.' };
			}
			const seeded = await seedSampleProject(sample);
			project = seeded.project;
			document = seeded.document;
		} else {
			// Parse at the read boundary so unsupported legacy writing formats stay
			// quarantined in IndexedDB instead of breaking valid screenplay projects.
			// Defaults (for example writingMode) still backfill supported older rows.
			const parsedProject = projectSchema.safeParse(storedProject);
			if (!parsedProject.success) {
				return { ok: false, error: projectReadError(storedProject) };
			}
			project = parsedProject.data;
		}

		if (!document) {
			document =
				(await documentsRepo.getDocument(project.documentId)) ??
				(await documentsRepo.getDocumentByProject(project.id));
		}

		const parsed = document ? scriptDocumentSchema.safeParse(document) : null;
		let validDocument = parsed?.success ? parsed.data : undefined;
		let recovered = false;
		if (!validDocument) {
			validDocument = await recoverDocumentFromSnapshot(project);
			recovered = Boolean(validDocument);
		}

		if (!validDocument) {
			return {
				ok: false,
				error: document
					? 'The saved screenplay appears to be corrupted and no valid recovery copy was found.'
					: 'The screenplay data is missing and no valid recovery copy was found.'
			};
		}

		await projectsRepo.touchProjectOpened(project.id);
		return { ok: true, project, document: validDocument, recovered };
	} catch (error) {
		return {
			ok: false,
			error:
				error instanceof Error ? error.message : 'Failed to open the project from local storage.'
		};
	}
}

export async function listStoredProjects(): Promise<Project[]> {
	const stored = await projectsRepo.listProjects();
	// Unsupported and malformed legacy rows are deliberately left untouched in
	// IndexedDB. Omitting them from the screenplay-only surface prevents one old
	// row from hiding every valid screenplay while keeping future recovery open.
	return stored.flatMap((project) => {
		const parsed = projectSchema.safeParse(project);
		return parsed.success ? [parsed.data] : [];
	});
}
