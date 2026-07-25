import { buildDocument } from './commands';
import { createAction, createSceneHeading } from './factories';
import { sortElementsByPosition } from './guards';
import { parseSceneHeading } from './scene-heading';
import { screenplayElementSchema } from './schemas';
import type { SceneHeadingMetadata, ScreenplayElement, ScriptDocument } from './types';
import { generateId } from '$lib/util/id';

export interface SceneRange {
	/** Stable scene key: the explicit scene id, or the heading id for legacy/null-linked scenes. */
	id: string;
	headingElementId: string;
	sceneIndex: number;
	startIndex: number;
	/** Exclusive end index in the position-sorted canonical element array. */
	endIndex: number;
	elements: readonly ScreenplayElement[];
}

export interface SceneOperationOptions {
	timestamp?: string;
	idFactory?: () => string;
}

export interface NewSceneOptions extends SceneOperationOptions {
	headingText?: string;
	actionText?: string;
	metadata?: Partial<SceneHeadingMetadata>;
}

export interface SceneMutationResult {
	document: ScriptDocument;
	sceneId: string;
	headingElementId: string;
}

export interface DuplicateSceneResult extends SceneMutationResult {
	elementIdMap: ReadonlyMap<string, string>;
}

export interface DeletedSceneTombstone {
	documentId: string;
	projectId: string;
	sceneId: string;
	headingElementId: string;
	sceneIndex: number;
	previousSceneId: string | null;
	nextSceneId: string | null;
	elements: readonly ScreenplayElement[];
}

export interface DeleteSceneResult {
	document: ScriptDocument;
	tombstone: DeletedSceneTombstone;
}

export interface ContinueSceneResult {
	document: ScriptDocument;
	sceneId: string;
	/** Persist this element id as the start anchor for the new visual card segment. */
	startElementId: string;
}

export interface InsertSceneDraftOptions extends SceneOperationOptions {
	/** Revision captured when the writer requested the preview. */
	expectedRevision: number;
	/** Scene fingerprint captured with the preview, when available. */
	expectedFingerprint?: string;
}

export interface InsertSceneDraftResult {
	document: ScriptDocument;
	sceneId: string;
	insertedElementIds: readonly string[];
}

export type ScenePlacement = 'before' | 'after';

function operationTimestamp(options: SceneOperationOptions): string {
	return options.timestamp ?? new Date().toISOString();
}

function nextUniqueId(factory: () => string, used: Set<string>): string {
	for (let attempt = 0; attempt < 100; attempt += 1) {
		const candidate = factory();
		if (candidate.length > 0 && !used.has(candidate)) {
			used.add(candidate);
			return candidate;
		}
	}
	throw new Error('Could not create a unique screenplay identity.');
}

function cloneElement(element: ScreenplayElement): ScreenplayElement {
	const base = { ...element, formatting: { ...element.formatting } };
	return 'metadata' in element
		? ({ ...base, metadata: { ...element.metadata } } as ScreenplayElement)
		: (base as ScreenplayElement);
}

/**
 * Derive contiguous scene ranges from heading boundaries. This intentionally
 * does not filter by `sceneId`: early Cadence templates have null scene links
 * until their first edit, while their heading id is already a stable key.
 */
export function deriveSceneRanges(document: ScriptDocument): SceneRange[] {
	const ordered = sortElementsByPosition(document.elements);
	const headingIndexes: number[] = [];
	ordered.forEach((element, index) => {
		if (element.type === 'scene_heading') headingIndexes.push(index);
	});

	return headingIndexes.map((startIndex, sceneIndex) => {
		const heading = ordered[startIndex];
		if (heading.type !== 'scene_heading') {
			throw new Error('Scene range does not begin with a scene heading.');
		}
		const endIndex = headingIndexes[sceneIndex + 1] ?? ordered.length;
		return {
			id: heading.sceneId ?? heading.id,
			headingElementId: heading.id,
			sceneIndex,
			startIndex,
			endIndex,
			elements: ordered.slice(startIndex, endIndex)
		};
	});
}

/** Elements before the first scene heading, preserved verbatim by every scene operation. */
export function deriveScreenplayPreamble(document: ScriptDocument): ScreenplayElement[] {
	const ordered = sortElementsByPosition(document.elements);
	const firstHeading = ordered.findIndex((element) => element.type === 'scene_heading');
	return ordered.slice(0, firstHeading < 0 ? ordered.length : firstHeading);
}

export function findSceneRange(document: ScriptDocument, sceneId: string): SceneRange | undefined {
	return deriveSceneRanges(document).find(
		(scene) => scene.id === sceneId || scene.headingElementId === sceneId
	);
}

function requireSceneRange(document: ScriptDocument, sceneId: string): SceneRange {
	const scene = findSceneRange(document, sceneId);
	if (!scene) throw new Error('The screenplay scene could not be found.');
	return scene;
}

function stableSerialize(value: unknown): string {
	if (value === null) return 'null';
	if (value === undefined) return 'undefined';
	if (typeof value === 'string') return JSON.stringify(value);
	if (typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value);
	if (typeof value === 'bigint') return `${value.toString()}n`;
	if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
	if (typeof value === 'object') {
		const record = value as Record<string, unknown>;
		return `{${Object.keys(record)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
			.join(',')}}`;
	}
	return JSON.stringify(String(value));
}

function fnv1a64(value: string): string {
	let hash = 0xcbf29ce484222325n;
	for (let index = 0; index < value.length; index += 1) {
		hash ^= BigInt(value.charCodeAt(index));
		hash = BigInt.asUintN(64, hash * 0x100000001b3n);
	}
	return hash.toString(16).padStart(16, '0');
}

/**
 * Build an opaque fingerprint for optimistic scene-draft insertion. It covers
 * the selected scene only, including its heading, outline metadata, body and
 * trailing notes.
 */
export function sceneFingerprint(document: ScriptDocument, sceneId: string): string {
	const scene = requireSceneRange(document, sceneId);
	return `scene-v1:${fnv1a64(
		stableSerialize({
			documentId: document.id,
			projectId: document.projectId,
			sceneId: scene.id,
			headingElementId: scene.headingElementId,
			elements: scene.elements
		})
	)}`;
}

function newSceneHeading(
	document: ScriptDocument,
	options: NewSceneOptions,
	used = new Set(document.elements.map((element) => element.id))
): ScreenplayElement {
	const idFactory = options.idFactory ?? generateId;
	const headingId = nextUniqueId(idFactory, used);
	const timestamp = operationTimestamp(options);
	const headingText = (options.headingText ?? 'INT. LOCATION - DAY').trim().toUpperCase();
	const parsed = parseSceneHeading(headingText);
	return createSceneHeading({
		id: headingId,
		sceneId: headingId,
		text: headingText,
		createdAt: timestamp,
		updatedAt: timestamp,
		metadata: {
			interiorExterior: parsed.interiorExterior,
			location: parsed.location,
			timeOfDay: parsed.timeOfDay,
			...options.metadata
		}
	});
}

function newSceneElements(
	document: ScriptDocument,
	options: NewSceneOptions
): { heading: ScreenplayElement; action: ScreenplayElement } {
	const used = new Set(document.elements.map((element) => element.id));
	const idFactory = options.idFactory ?? generateId;
	const heading = newSceneHeading(document, options, used);
	const actionId = nextUniqueId(idFactory, used);
	const timestamp = operationTimestamp(options);
	const action = createAction({
		id: actionId,
		sceneId: heading.id,
		text: options.actionText ?? '',
		createdAt: timestamp,
		updatedAt: timestamp
	});
	return { heading, action };
}

function addSceneAt(
	document: ScriptDocument,
	targetSceneId: string | null,
	placement: ScenePlacement,
	options: NewSceneOptions
): SceneMutationResult {
	const ordered = sortElementsByPosition(document.elements);
	const existingScenes = deriveSceneRanges(document);
	if (targetSceneId === null && existingScenes.length === 0) {
		const firstBodyIndex = ordered.findIndex((element) =>
			['action', 'character', 'dialogue', 'parenthetical', 'shot', 'general_text'].includes(
				element.type
			)
		);
		if (firstBodyIndex >= 0) {
			const heading = newSceneHeading(document, options);
			const elements = [
				...ordered.slice(0, firstBodyIndex),
				heading,
				...ordered.slice(firstBodyIndex).map((element) => ({
					...element,
					sceneId: heading.id
				}))
			] as ScreenplayElement[];
			return {
				document: buildDocument(document, elements, operationTimestamp(options)),
				sceneId: heading.id,
				headingElementId: heading.id
			};
		}
	}
	let insertionIndex = ordered.length;
	if (targetSceneId !== null) {
		const target = requireSceneRange(document, targetSceneId);
		insertionIndex = placement === 'before' ? target.startIndex : target.endIndex;
	}
	const { heading, action } = newSceneElements(document, options);
	const elements = [
		...ordered.slice(0, insertionIndex),
		heading,
		action,
		...ordered.slice(insertionIndex)
	];
	return {
		document: buildDocument(document, elements, operationTimestamp(options)),
		sceneId: heading.id,
		headingElementId: heading.id
	};
}

/** Add a canonical scene immediately before a target. Pass null for the first scene. */
export function addSceneBefore(
	document: ScriptDocument,
	targetSceneId: string | null,
	options: NewSceneOptions = {}
): SceneMutationResult {
	return addSceneAt(document, targetSceneId, 'before', options);
}

/** Add a canonical scene immediately after a target. Pass null when no scene exists yet. */
export function addSceneAfter(
	document: ScriptDocument,
	targetSceneId: string | null,
	options: NewSceneOptions = {}
): SceneMutationResult {
	return addSceneAt(document, targetSceneId, 'after', options);
}

function remapReference(
	value: string | null,
	elementIds: ReadonlyMap<string, string>,
	references: Map<string, string>,
	idFactory: () => string,
	used: Set<string>
): string | null {
	if (value === null) return null;
	const elementIdentity = elementIds.get(value);
	if (elementIdentity) return elementIdentity;
	const existing = references.get(value);
	if (existing) return existing;
	const remapped = nextUniqueId(idFactory, used);
	references.set(value, remapped);
	return remapped;
}

interface RemapElementsOptions {
	/** Pre-allocated fresh id for every source element, keyed by source id. */
	elementIdMap: ReadonlyMap<string, string>;
	/** Scene key every copied element is re-linked to. */
	sceneId: string;
	idFactory: () => string;
	/** Identities already taken; extended in place as references are allocated. */
	used: Set<string>;
	timestamp: string;
	/** Clear `hidden`/`archived` so copies always start visible. */
	resetVisibility?: boolean;
}

/**
 * Copy elements into a scene under brand-new identities. Character and
 * dual-dialogue references are remapped consistently within one call, so a
 * copied cue and its dialogue still point at the same new character.
 */
function remapElementsIntoScene(
	elements: readonly ScreenplayElement[],
	options: RemapElementsOptions
): ScreenplayElement[] {
	const { elementIdMap, sceneId, idFactory, used, timestamp } = options;
	const characterIds = new Map<string, string>();
	const dualDialogueIds = new Map<string, string>();

	return elements.map((element): ScreenplayElement => {
		const common = {
			...cloneElement(element),
			id: elementIdMap.get(element.id)!,
			sceneId,
			characterId: remapReference(element.characterId, elementIdMap, characterIds, idFactory, used),
			createdAt: timestamp,
			updatedAt: timestamp,
			revision: 1,
			...(options.resetVisibility ? { hidden: false, archived: false } : {})
		};
		if (element.type !== 'dialogue') return common as ScreenplayElement;
		return {
			...common,
			type: 'dialogue',
			metadata: {
				...element.metadata,
				dualDialogueGroupId: remapReference(
					element.metadata.dualDialogueGroupId,
					new Map(),
					dualDialogueIds,
					idFactory,
					used
				)
			}
		};
	});
}

const INSERTABLE_DRAFT_BODY_TYPES = new Set<ScreenplayElement['type']>([
	'action',
	'character',
	'dialogue',
	'parenthetical',
	'transition'
]);

/**
 * Append an explicitly approved draft to an existing scene without replacing
 * any screenplay content. Incoming identities are never trusted or reused.
 */
export function insertSceneDraft(
	document: ScriptDocument,
	sceneId: string,
	bodyElements: readonly ScreenplayElement[],
	options: InsertSceneDraftOptions
): InsertSceneDraftResult {
	if (document.revision !== options.expectedRevision) {
		throw new Error(
			'The screenplay changed after this scene draft was prepared. Preview the scene again before inserting.'
		);
	}

	const scene = requireSceneRange(document, sceneId);
	if (
		options.expectedFingerprint !== undefined &&
		sceneFingerprint(document, scene.id) !== options.expectedFingerprint
	) {
		throw new Error(
			'The scene changed after this draft was prepared. Preview the scene again before inserting.'
		);
	}

	const insertable = bodyElements.flatMap((element) => {
		const parsed = screenplayElementSchema.safeParse(element);
		return parsed.success && INSERTABLE_DRAFT_BODY_TYPES.has(parsed.data.type) ? [parsed.data] : [];
	});
	if (insertable.length === 0) {
		throw new Error('The scene draft does not contain insertable screenplay body content.');
	}
	if (new Set(insertable.map((element) => element.id)).size !== insertable.length) {
		throw new Error('The scene draft contains duplicate screenplay identities.');
	}

	const ordered = sortElementsByPosition(document.elements);
	const used = new Set<string>();
	const reserveIdentities = (element: ScreenplayElement): void => {
		used.add(element.id);
		if (element.sceneId) used.add(element.sceneId);
		if (element.characterId) used.add(element.characterId);
		if (element.type === 'dialogue' && element.metadata.dualDialogueGroupId) {
			used.add(element.metadata.dualDialogueGroupId);
		}
	};
	document.elements.forEach(reserveIdentities);
	bodyElements.forEach(reserveIdentities);
	const idFactory = options.idFactory ?? generateId;
	const timestamp = operationTimestamp(options);
	const elementIdMap = new Map<string, string>();
	for (const element of insertable) {
		elementIdMap.set(element.id, nextUniqueId(idFactory, used));
	}

	const inserted = remapElementsIntoScene(insertable, {
		elementIdMap,
		sceneId: scene.id,
		idFactory,
		used,
		timestamp,
		resetVisibility: true
	});

	let insertionIndex = scene.endIndex;
	while (
		insertionIndex > scene.startIndex + 1 &&
		['note', 'page_break', 'act_break'].includes(ordered[insertionIndex - 1]?.type ?? '')
	) {
		insertionIndex -= 1;
	}
	const elements = [
		...ordered.slice(0, insertionIndex),
		...inserted,
		...ordered.slice(insertionIndex)
	];

	return {
		document: buildDocument(document, elements, timestamp),
		sceneId: scene.id,
		insertedElementIds: inserted.map((element) => element.id)
	};
}

/** Duplicate a complete contiguous scene, remapping every internal identity. */
export function duplicateScene(
	document: ScriptDocument,
	sceneId: string,
	options: SceneOperationOptions = {}
): DuplicateSceneResult {
	const source = requireSceneRange(document, sceneId);
	const ordered = sortElementsByPosition(document.elements);
	const used = new Set(document.elements.map((element) => element.id));
	const idFactory = options.idFactory ?? generateId;
	const timestamp = operationTimestamp(options);
	const elementIdMap = new Map<string, string>();
	for (const element of source.elements) {
		elementIdMap.set(element.id, nextUniqueId(idFactory, used));
	}
	const newHeadingId = elementIdMap.get(source.headingElementId);
	if (!newHeadingId) throw new Error('The source scene heading could not be duplicated.');

	const duplicated = remapElementsIntoScene(source.elements, {
		elementIdMap,
		sceneId: newHeadingId,
		idFactory,
		used,
		timestamp
	});

	const elements = [
		...ordered.slice(0, source.endIndex),
		...duplicated,
		...ordered.slice(source.endIndex)
	];
	return {
		document: buildDocument(document, elements, timestamp),
		sceneId: newHeadingId,
		headingElementId: newHeadingId,
		elementIdMap
	};
}

/** Reorder all scenes using a complete permutation of current scene keys. */
export function reorderScenes(
	document: ScriptDocument,
	orderedSceneIds: readonly string[],
	options: Pick<SceneOperationOptions, 'timestamp'> = {}
): ScriptDocument {
	const ranges = deriveSceneRanges(document);
	if (orderedSceneIds.length !== ranges.length) {
		throw new Error('Scene order must include every screenplay scene exactly once.');
	}
	const requested = orderedSceneIds.map((id) => requireSceneRange(document, id));
	if (new Set(requested.map((scene) => scene.id)).size !== ranges.length) {
		throw new Error('Scene order contains a duplicate or missing scene.');
	}
	return buildDocument(
		document,
		[...deriveScreenplayPreamble(document), ...requested.flatMap((scene) => scene.elements)],
		operationTimestamp(options)
	);
}

/** Move one scene before or after another scene. */
export function reorderScene(
	document: ScriptDocument,
	sceneId: string,
	targetSceneId: string,
	placement: ScenePlacement,
	options: Pick<SceneOperationOptions, 'timestamp'> = {}
): ScriptDocument {
	const ranges = deriveSceneRanges(document);
	const moving = requireSceneRange(document, sceneId);
	const target = requireSceneRange(document, targetSceneId);
	if (moving.id === target.id) return document;
	const ids = ranges.map((scene) => scene.id).filter((id) => id !== moving.id);
	const targetIndex = ids.indexOf(target.id);
	ids.splice(targetIndex + (placement === 'after' ? 1 : 0), 0, moving.id);
	return reorderScenes(document, ids, options);
}

/** Move one scene to a zero-based scene index. */
export function moveScene(
	document: ScriptDocument,
	sceneId: string,
	toIndex: number,
	options: Pick<SceneOperationOptions, 'timestamp'> = {}
): ScriptDocument {
	const ranges = deriveSceneRanges(document);
	const moving = requireSceneRange(document, sceneId);
	if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= ranges.length) {
		throw new Error('Scene position is outside the screenplay.');
	}
	const ids = ranges.map((scene) => scene.id).filter((id) => id !== moving.id);
	ids.splice(toIndex, 0, moving.id);
	return reorderScenes(document, ids, options);
}

/** Remove a complete scene and return a restorable, non-canonical tombstone. */
export function deleteScene(
	document: ScriptDocument,
	sceneId: string,
	options: Pick<SceneOperationOptions, 'timestamp'> = {}
): DeleteSceneResult {
	const ranges = deriveSceneRanges(document);
	const scene = requireSceneRange(document, sceneId);
	const ordered = sortElementsByPosition(document.elements);
	return {
		document: buildDocument(
			document,
			[...ordered.slice(0, scene.startIndex), ...ordered.slice(scene.endIndex)],
			operationTimestamp(options)
		),
		tombstone: {
			documentId: document.id,
			projectId: document.projectId,
			sceneId: scene.id,
			headingElementId: scene.headingElementId,
			sceneIndex: scene.sceneIndex,
			previousSceneId: ranges[scene.sceneIndex - 1]?.id ?? null,
			nextSceneId: ranges[scene.sceneIndex + 1]?.id ?? null,
			elements: scene.elements.map(cloneElement)
		}
	};
}

/** Restore a recently deleted scene near its original neighbours with its original IDs. */
export function restoreDeletedScene(
	document: ScriptDocument,
	tombstone: DeletedSceneTombstone,
	options: Pick<SceneOperationOptions, 'timestamp'> = {}
): SceneMutationResult {
	if (tombstone.documentId !== document.id || tombstone.projectId !== document.projectId) {
		throw new Error('The deleted scene belongs to a different screenplay.');
	}
	const existingElementIds = new Set(document.elements.map((element) => element.id));
	if (tombstone.elements.some((element) => existingElementIds.has(element.id))) {
		throw new Error('The deleted scene cannot be restored because its content already exists.');
	}
	if (deriveSceneRanges(document).some((scene) => scene.id === tombstone.sceneId)) {
		throw new Error('The deleted scene cannot be restored because its scene id already exists.');
	}

	const ordered = sortElementsByPosition(document.elements);
	const ranges = deriveSceneRanges(document);
	const next = tombstone.nextSceneId
		? ranges.find((scene) => scene.id === tombstone.nextSceneId)
		: undefined;
	const previous = tombstone.previousSceneId
		? ranges.find((scene) => scene.id === tombstone.previousSceneId)
		: undefined;
	const fallback = ranges[Math.min(tombstone.sceneIndex, ranges.length - 1)];
	const insertionIndex =
		next?.startIndex ?? previous?.endIndex ?? fallback?.startIndex ?? ordered.length;
	const elements = [
		...ordered.slice(0, insertionIndex),
		...tombstone.elements.map(cloneElement),
		...ordered.slice(insertionIndex)
	];
	return {
		document: buildDocument(document, elements, operationTimestamp(options)),
		sceneId: tombstone.sceneId,
		headingElementId: tombstone.headingElementId
	};
}

/** Add another canonical block to a scene and return its visual-segment anchor. */
export function continueScene(
	document: ScriptDocument,
	sceneId: string,
	options: SceneOperationOptions & { actionText?: string } = {}
): ContinueSceneResult {
	const scene = requireSceneRange(document, sceneId);
	const ordered = sortElementsByPosition(document.elements);
	const used = new Set(document.elements.map((element) => element.id));
	const timestamp = operationTimestamp(options);
	const action = createAction({
		id: nextUniqueId(options.idFactory ?? generateId, used),
		sceneId: scene.id,
		text: options.actionText ?? '',
		createdAt: timestamp,
		updatedAt: timestamp
	});
	const elements = [...ordered.slice(0, scene.endIndex), action, ...ordered.slice(scene.endIndex)];
	return {
		document: buildDocument(document, elements, timestamp),
		sceneId: scene.id,
		startElementId: action.id
	};
}

/**
 * Explicitly split a scene by inserting a real heading before an existing body
 * element. Content is never split or moved unless this function is called.
 */
export function splitSceneAtElement(
	document: ScriptDocument,
	sceneId: string,
	elementId: string,
	options: NewSceneOptions = {}
): SceneMutationResult {
	const scene = requireSceneRange(document, sceneId);
	if (elementId === scene.headingElementId) {
		throw new Error('A scene cannot be split before its own heading.');
	}
	const splitIndex = sortElementsByPosition(document.elements).findIndex(
		(element, index) =>
			index > scene.startIndex && index < scene.endIndex && element.id === elementId
	);
	if (splitIndex < 0) throw new Error('The split point is not inside the selected scene.');

	const ordered = sortElementsByPosition(document.elements);
	const heading = newSceneHeading(document, options);
	const elements = [...ordered.slice(0, splitIndex), heading, ...ordered.slice(splitIndex)];
	return {
		document: buildDocument(document, elements, operationTimestamp(options)),
		sceneId: heading.id,
		headingElementId: heading.id
	};
}
