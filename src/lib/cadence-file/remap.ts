import type { ScreenplayElement } from '$lib/screenplay/types';
import { CadenceFileError } from './errors';
import type { CadenceArchiveBundle, CadenceArchiveBundleInput, CadenceScreenplay } from './schemas';
import { validateCadenceBundle } from './validate';

export type CadenceCopyIdKind =
	| 'project'
	| 'document'
	| 'element'
	| 'scene'
	| 'character'
	| 'dual-dialogue'
	| 'location'
	| 'snapshot'
	| 'session'
	| 'note'
	| 'comment';

export type CadenceCopyIdFactory = (
	kind: CadenceCopyIdKind,
	sourceId: string,
	attempt: number
) => string;

export interface CadenceCopyOptions {
	idFactory?: CadenceCopyIdFactory;
}

export interface CadenceCopyResult {
	bundle: CadenceArchiveBundle;
	sourceProjectId: string;
	targetProjectId: string;
	sourceDocumentId: string;
	targetDocumentId: string;
}

interface IdMaps {
	projectId: string;
	documentId: string;
	elements: Map<string, string>;
	scenes: Map<string, string>;
	characters: Map<string, string>;
	dualDialogueGroups: Map<string, string>;
	locations: Map<string, string>;
	snapshots: Map<string, string>;
	sessions: Map<string, string>;
	notes: Map<string, string>;
	comments: Map<string, string>;
}

function defaultIdFactory(kind: CadenceCopyIdKind): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `${kind}-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function add(set: Set<string>, value: string | null | undefined): void {
	if (value) set.add(value);
}

function collectElementIds(documents: readonly CadenceScreenplay[]): Set<string> {
	const ids = new Set<string>();
	for (const document of documents) {
		for (const element of document.elements) add(ids, element.id);
	}
	return ids;
}

function allocateMaps(bundle: CadenceArchiveBundle, options: CadenceCopyOptions): IdMaps {
	const factory = options.idFactory ?? defaultIdFactory;
	const used = new Set<string>();
	const allocate = (kind: CadenceCopyIdKind, sourceId: string): string => {
		for (let attempt = 0; attempt < 32; attempt += 1) {
			const candidate = factory(kind, sourceId, attempt);
			if (
				candidate.length > 0 &&
				candidate.length <= 160 &&
				candidate !== sourceId &&
				!used.has(candidate)
			) {
				used.add(candidate);
				return candidate;
			}
		}
		throw new CadenceFileError(
			'invalid_data',
			'Cadence could not generate unique identifiers for the imported copy.'
		);
	};
	const mapSet = (kind: CadenceCopyIdKind, sources: ReadonlySet<string>): Map<string, string> =>
		new Map([...sources].sort().map((source) => [source, allocate(kind, source)]));

	const documents = [bundle.screenplay, ...bundle.history.snapshots.map((item) => item.document)];
	const elementSources = collectElementIds(documents);
	const sceneSources = new Set<string>();
	const characterSources = new Set<string>();
	const dualDialogueSources = new Set<string>();
	for (const document of documents) {
		for (const element of document.elements) {
			add(sceneSources, element.sceneId);
			add(characterSources, element.characterId);
			if (element.type === 'dialogue') {
				add(dualDialogueSources, element.metadata.dualDialogueGroupId);
			}
		}
	}
	for (const character of bundle.entities.characters) {
		add(characterSources, character.id);
		add(sceneSources, character.firstAppearanceSceneId);
		for (const relationship of character.relationships) {
			add(characterSources, relationship.characterId);
		}
	}
	for (const comment of bundle.entities.comments) {
		add(elementSources, comment.elementId);
		add(sceneSources, comment.sceneId);
	}
	add(elementSources, bundle.workspace.activeElementId);
	add(sceneSources, bundle.workspace.activeSceneId);
	if (bundle.workspace.cursor) add(elementSources, bundle.workspace.cursor.elementId);
	for (const segment of bundle.workspace.cardSegments) {
		add(sceneSources, segment.sceneId);
		for (const elementId of segment.breakBeforeElementIds) add(elementSources, elementId);
	}
	for (const sceneId of bundle.workspace.collapsedSceneIds) add(sceneSources, sceneId);

	const elementMap = mapSet('element', elementSources);
	// A scene commonly uses its heading element id. Reuse that mapping so the
	// identity relationship remains true in every historical document.
	const unmappedSceneSources = new Set(
		[...sceneSources].filter((sceneId) => !elementMap.has(sceneId))
	);
	const characterWithoutElementIdentity = new Set(
		[...characterSources].filter((characterId) => !elementMap.has(characterId))
	);

	return {
		projectId: allocate('project', bundle.manifest.projectId),
		documentId: allocate('document', bundle.screenplay.id),
		elements: elementMap,
		scenes: mapSet('scene', unmappedSceneSources),
		characters: mapSet('character', characterWithoutElementIdentity),
		dualDialogueGroups: mapSet('dual-dialogue', dualDialogueSources),
		locations: mapSet(
			'location',
			new Set(bundle.entities.locations.map((location) => location.id))
		),
		snapshots: mapSet('snapshot', new Set(bundle.history.snapshots.map((snapshot) => snapshot.id))),
		sessions: mapSet(
			'session',
			new Set(bundle.history.writingSessions.map((session) => session.id))
		),
		notes: mapSet(
			'note',
			new Set(bundle.entities.projectNote ? [bundle.entities.projectNote.id] : [])
		),
		comments: mapSet('comment', new Set(bundle.entities.comments.map((comment) => comment.id)))
	};
}

function mapped(map: ReadonlyMap<string, string>, value: string): string {
	const target = map.get(value);
	if (!target) {
		throw new CadenceFileError(
			'broken_reference',
			'The project contains an identifier that could not be remapped.'
		);
	}
	return target;
}

function mappedNullable(map: ReadonlyMap<string, string>, value: string | null): string | null {
	return value === null ? null : mapped(map, value);
}

function mapScene(maps: IdMaps, value: string | null): string | null {
	if (value === null) return null;
	return maps.elements.get(value) ?? mapped(maps.scenes, value);
}

function mapCharacter(maps: IdMaps, value: string | null): string | null {
	if (value === null) return null;
	return maps.elements.get(value) ?? mapped(maps.characters, value);
}

function remapElement(element: ScreenplayElement, maps: IdMaps): ScreenplayElement {
	const base = {
		...element,
		id: mapped(maps.elements, element.id),
		sceneId: mapScene(maps, element.sceneId),
		characterId: mapCharacter(maps, element.characterId),
		formatting: { ...element.formatting }
	};
	if (element.type === 'dialogue') {
		return {
			...base,
			type: 'dialogue',
			metadata: {
				...element.metadata,
				dualDialogueGroupId: mappedNullable(
					maps.dualDialogueGroups,
					element.metadata.dualDialogueGroupId
				)
			}
		};
	}
	if ('metadata' in element) {
		return { ...base, type: element.type, metadata: { ...element.metadata } } as ScreenplayElement;
	}
	return base as ScreenplayElement;
}

function remapDocument(document: CadenceScreenplay, maps: IdMaps): CadenceScreenplay {
	return {
		...document,
		id: maps.documentId,
		projectId: maps.projectId,
		elements: document.elements.map((element) => remapElement(element, maps)),
		metadata: { ...document.metadata }
	} as CadenceScreenplay;
}

export function remapCadenceBundleAsCopy(
	input: CadenceArchiveBundleInput | CadenceArchiveBundle,
	options: CadenceCopyOptions = {}
): CadenceCopyResult {
	const source = validateCadenceBundle(input).bundle;
	const maps = allocateMaps(source, options);
	const remapped: CadenceArchiveBundleInput = {
		manifest: { ...source.manifest, projectId: maps.projectId, assets: [] },
		screenplay: remapDocument(source.screenplay, maps),
		entities: {
			...source.entities,
			projectNote: source.entities.projectNote
				? {
						...source.entities.projectNote,
						id: mapped(maps.notes, source.entities.projectNote.id),
						projectId: maps.projectId
					}
				: null,
			comments: source.entities.comments.map((comment) => ({
				...comment,
				id: mapped(maps.comments, comment.id),
				projectId: maps.projectId,
				documentId: maps.documentId,
				sceneId: mapScene(maps, comment.sceneId),
				elementId: mappedNullable(maps.elements, comment.elementId),
				threadId: mapped(maps.comments, comment.threadId),
				parentId: mappedNullable(maps.comments, comment.parentId)
			})),
			characters: source.entities.characters.map((character) => ({
				...character,
				id: mapCharacter(maps, character.id)!,
				aliases: [...character.aliases],
				relationships: character.relationships.map((relationship) => ({
					...relationship,
					characterId: mapCharacter(maps, relationship.characterId)!
				})),
				firstAppearanceSceneId: mapScene(maps, character.firstAppearanceSceneId)
			})),
			locations: source.entities.locations.map((location) => ({
				...location,
				id: mapped(maps.locations, location.id)
			}))
		},
		workspace: {
			...source.workspace,
			activeSceneId: mapScene(maps, source.workspace.activeSceneId),
			activeElementId: mappedNullable(maps.elements, source.workspace.activeElementId),
			cursor: source.workspace.cursor
				? {
						elementId: mapped(maps.elements, source.workspace.cursor.elementId),
						offset: source.workspace.cursor.offset
					}
				: null,
			cardSegments: source.workspace.cardSegments.map((segment) => ({
				sceneId: mapScene(maps, segment.sceneId)!,
				breakBeforeElementIds: segment.breakBeforeElementIds.map((elementId) =>
					mapped(maps.elements, elementId)
				)
			})),
			collapsedSceneIds: source.workspace.collapsedSceneIds.map((sceneId) =>
				mapScene(maps, sceneId)!
			)
		},
		history: {
			...source.history,
			snapshots: source.history.snapshots.map((snapshot) => ({
				...snapshot,
				id: mapped(maps.snapshots, snapshot.id),
				documentId: maps.documentId,
				projectId: maps.projectId,
				document: remapDocument(snapshot.document, maps)
			})),
			writingSessions: source.history.writingSessions.map((session) => ({
				...session,
				id: mapped(maps.sessions, session.id),
				projectId: maps.projectId
			}))
		}
	};
	const target = validateCadenceBundle(remapped).bundle;
	return {
		bundle: target,
		sourceProjectId: source.manifest.projectId,
		targetProjectId: maps.projectId,
		sourceDocumentId: source.screenplay.id,
		targetDocumentId: maps.documentId
	};
}
