import type { ScreenplayElement } from '$lib/screenplay/types';
import { CadenceFileError } from './errors';
import {
	cadenceArchiveBundleSchema,
	type CadenceArchiveBundle,
	type CadenceArchiveBundleInput,
	type CadenceWorkspace
} from './schemas';

export interface CadenceValidationResult {
	bundle: CadenceArchiveBundle;
	warnings: string[];
}

function broken(message: string, detail?: string): never {
	throw new CadenceFileError('broken_reference', message, detail);
}

function requireUnique(values: readonly string[], label: string): void {
	const seen = new Set<string>();
	for (const value of values) {
		if (seen.has(value)) broken(`The project contains duplicate ${label} identifiers.`);
		seen.add(value);
	}
}

function sceneIdForHeading(element: ScreenplayElement): string | null {
	return element.type === 'scene_heading' ? (element.sceneId ?? element.id) : null;
}

function normalizeWorkspace(
	workspace: CadenceWorkspace,
	elements: readonly ScreenplayElement[]
): { workspace: CadenceWorkspace; warnings: string[] } {
	const warnings: string[] = [];
	const elementById = new Map(elements.map((element) => [element.id, element]));
	const sceneHeadingById = new Map<string, ScreenplayElement>();
	const sceneElementIds = new Map<string, Set<string>>();
	const elementSceneById = new Map<string, string | null>();
	let currentSceneId: string | null = null;

	for (const element of [...elements].sort((a, b) => a.position - b.position)) {
		if (element.type === 'scene_heading') {
			currentSceneId = sceneIdForHeading(element);
			if (currentSceneId) sceneHeadingById.set(currentSceneId, element);
		}
		elementSceneById.set(element.id, currentSceneId);
		if (!currentSceneId) continue;
		const ids = sceneElementIds.get(currentSceneId) ?? new Set<string>();
		ids.add(element.id);
		sceneElementIds.set(currentSceneId, ids);
	}

	const firstSceneId = sceneHeadingById.keys().next().value ?? null;
	let activeElementId = workspace.activeElementId;
	if (activeElementId !== null && !elementById.has(activeElementId)) {
		activeElementId = null;
		warnings.push('The saved active screenplay block was unavailable and was reset.');
	}
	if (!activeElementId && workspace.cursor && elementById.has(workspace.cursor.elementId)) {
		activeElementId = workspace.cursor.elementId;
		warnings.push('The saved active screenplay block was restored from the cursor target.');
	}

	let activeSceneId: string | null;
	if (workspace.writingMode === 'cards') {
		const inferredSceneId = activeElementId
			? (elementSceneById.get(activeElementId) ?? null)
			: null;
		activeSceneId =
			(inferredSceneId && sceneHeadingById.has(inferredSceneId) ? inferredSceneId : null) ??
			(workspace.activeSceneId && sceneHeadingById.has(workspace.activeSceneId)
				? workspace.activeSceneId
				: firstSceneId);
		const validElements = activeSceneId ? sceneElementIds.get(activeSceneId) : undefined;
		if (!activeElementId || !validElements?.has(activeElementId)) {
			activeElementId = activeSceneId ? (sceneHeadingById.get(activeSceneId)?.id ?? null) : null;
		}
	} else if (activeElementId) {
		activeSceneId = elementSceneById.get(activeElementId) ?? null;
	} else {
		activeSceneId =
			workspace.activeSceneId && sceneHeadingById.has(workspace.activeSceneId)
				? workspace.activeSceneId
				: firstSceneId;
		activeElementId = activeSceneId
			? (sceneHeadingById.get(activeSceneId)?.id ?? null)
			: (elements[0]?.id ?? null);
	}
	if (activeSceneId !== workspace.activeSceneId) {
		warnings.push('The saved active scene was adjusted to match the active screenplay block.');
	}

	const activeElement = activeElementId ? elementById.get(activeElementId) : undefined;
	let cursor: CadenceWorkspace['cursor'] = activeElementId
		? { elementId: activeElementId, offset: 0 }
		: null;
	if (workspace.cursor && workspace.cursor.elementId === activeElementId && activeElement) {
		const offset = Math.min(workspace.cursor.offset, activeElement.text.length);
		if (offset !== workspace.cursor.offset)
			warnings.push('The saved cursor offset was clamped to valid text.');
		cursor = { elementId: activeElement.id, offset };
	} else if (workspace.cursor) {
		warnings.push('The saved cursor target was adjusted to match the active screenplay block.');
	}

	const zoom = Math.max(0.7, Math.min(1.5, workspace.zoom));
	if (zoom !== workspace.zoom)
		warnings.push('The saved zoom level was clamped to a supported value.');

	const cardSegmentsByScene = new Map<string, string[]>();
	for (const segment of workspace.cardSegments) {
		const validElements = sceneElementIds.get(segment.sceneId);
		if (!validElements || !sceneHeadingById.has(segment.sceneId)) {
			warnings.push('A card continuation for a missing scene was discarded.');
			continue;
		}
		const headingId = sceneHeadingById.get(segment.sceneId)?.id;
		const validBreaks = [
			...new Set(
				segment.breakBeforeElementIds.filter(
					(elementId) => validElements.has(elementId) && elementId !== headingId
				)
			)
		];
		if (validBreaks.length !== segment.breakBeforeElementIds.length) {
			warnings.push('An invalid card continuation point was discarded.');
		}
		const existing = cardSegmentsByScene.get(segment.sceneId) ?? [];
		if (cardSegmentsByScene.has(segment.sceneId)) {
			warnings.push('Duplicate card-continuation records were merged for one scene.');
		}
		cardSegmentsByScene.set(
			segment.sceneId,
			[...existing, ...validBreaks].filter(
				(elementId, index, values) => values.indexOf(elementId) === index
			)
		);
	}
	const cardSegments: CadenceWorkspace['cardSegments'] = [...cardSegmentsByScene].map(
		([sceneId, breakBeforeElementIds]) => ({ sceneId, breakBeforeElementIds })
	);

	const collapsedSceneIds = [
		...new Set(workspace.collapsedSceneIds.filter((sceneId) => sceneHeadingById.has(sceneId)))
	];
	if (collapsedSceneIds.length !== workspace.collapsedSceneIds.length) {
		warnings.push('A collapsed-state reference for a missing scene was discarded.');
	}

	return {
		workspace: {
			...workspace,
			activeSceneId,
			activeElementId,
			cursor,
			zoom,
			cardSegments,
			collapsedSceneIds
		},
		warnings
	};
}

function validateComments(bundle: CadenceArchiveBundle): void {
	const { comments } = bundle.entities;
	requireUnique(
		comments.map((comment) => comment.id),
		'comment'
	);
	const byId = new Map(comments.map((comment) => [comment.id, comment]));
	const elements = new Map(bundle.screenplay.elements.map((element) => [element.id, element]));
	const sceneIds = new Set(
		bundle.screenplay.elements
			.filter((element) => element.type === 'scene_heading')
			.map((element) => element.sceneId ?? element.id)
	);
	const sceneByElement = new Map<string, string | null>();
	let currentSceneId: string | null = null;
	for (const element of [...bundle.screenplay.elements].sort((a, b) => a.position - b.position)) {
		if (element.type === 'scene_heading') currentSceneId = element.sceneId ?? element.id;
		sceneByElement.set(element.id, currentSceneId);
	}

	for (const comment of comments) {
		if (
			comment.projectId !== bundle.manifest.projectId ||
			comment.documentId !== bundle.screenplay.id
		) {
			broken('A comment belongs to a different project or screenplay.');
		}
		if (comment.parentId !== null) {
			const parent = byId.get(comment.parentId);
			if (!parent) broken('A comment reply references a missing parent.');
			if (parent.threadId !== comment.threadId) {
				broken('A comment reply references a different thread.');
			}
			if (
				parent.sceneId !== comment.sceneId ||
				parent.elementId !== comment.elementId ||
				parent.rangeStart !== comment.rangeStart ||
				parent.rangeEnd !== comment.rangeEnd
			) {
				broken('A comment reply does not share its thread anchor.');
			}
		}
		const root = byId.get(comment.threadId);
		if (!root || root.parentId !== null || root.threadId !== root.id) {
			broken('A comment references an invalid thread root.');
		}
		const anchoredElement = comment.elementId ? elements.get(comment.elementId) : undefined;
		if (comment.elementId !== null && !anchoredElement) {
			broken('A comment references a missing screenplay block.');
		}
		if (comment.sceneId !== null && !sceneIds.has(comment.sceneId)) {
			broken('A comment references a missing screenplay scene.');
		}
		if (anchoredElement && comment.sceneId !== sceneByElement.get(anchoredElement.id)) {
			broken('A comment screenplay block does not belong to its referenced scene.');
		}
		if (
			anchoredElement &&
			comment.rangeEnd !== null &&
			comment.rangeEnd > anchoredElement.text.length
		) {
			broken('A comment range extends beyond its screenplay block.');
		}
	}

	const visitState = new Map<string, 'visiting' | 'done'>();
	for (const comment of comments) {
		let cursor: (typeof comments)[number] | undefined = comment;
		const path: string[] = [];
		while (cursor) {
			const state = visitState.get(cursor.id);
			if (state === 'visiting') broken('A comment thread contains a parent cycle.');
			if (state === 'done') break;
			visitState.set(cursor.id, 'visiting');
			path.push(cursor.id);
			cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
		}
		for (const id of path) visitState.set(id, 'done');
	}
}

function validateEntities(bundle: CadenceArchiveBundle): void {
	const sceneIds = new Set(
		bundle.screenplay.elements
			.filter((element) => element.type === 'scene_heading')
			.map((element) => element.sceneId ?? element.id)
	);
	const characterIds = new Set(bundle.entities.characters.map((character) => character.id));
	requireUnique([...characterIds], 'character');
	requireUnique(
		bundle.entities.locations.map((location) => location.id),
		'location'
	);

	for (const character of bundle.entities.characters) {
		if (character.firstAppearanceSceneId && !sceneIds.has(character.firstAppearanceSceneId)) {
			broken('A character references a missing first-appearance scene.');
		}
		for (const relationship of character.relationships) {
			if (!characterIds.has(relationship.characterId)) {
				broken('A character relationship references a missing character.');
			}
		}
	}

	// Null character links remain valid for legacy/general blocks. Every explicit
	// link in the current screenplay, however, must resolve to an archived entity
	// so copy-import can remap it without manufacturing a dangling identity.
	for (const element of bundle.screenplay.elements) {
		if (element.characterId !== null && !characterIds.has(element.characterId)) {
			broken('A screenplay block references a missing character.');
		}
	}

	const note = bundle.entities.projectNote;
	if (note && note.projectId !== bundle.manifest.projectId) {
		broken('The project note belongs to a different project.');
	}
}

function validateHistory(bundle: CadenceArchiveBundle): void {
	requireUnique(
		bundle.history.snapshots.map((snapshot) => snapshot.id),
		'snapshot'
	);
	requireUnique(
		bundle.history.writingSessions.map((session) => session.id),
		'writing session'
	);
	for (const snapshot of bundle.history.snapshots) {
		if (
			snapshot.projectId !== bundle.manifest.projectId ||
			snapshot.documentId !== bundle.screenplay.id ||
			snapshot.document.projectId !== bundle.manifest.projectId ||
			snapshot.document.id !== bundle.screenplay.id
		) {
			broken('A history snapshot belongs to a different project or screenplay.');
		}
	}
	for (const session of bundle.history.writingSessions) {
		if (session.projectId !== bundle.manifest.projectId) {
			broken('A writing session belongs to a different project.');
		}
	}
}

export function validateCadenceBundle(
	input: CadenceArchiveBundleInput | CadenceArchiveBundle
): CadenceValidationResult {
	const parsed = cadenceArchiveBundleSchema.safeParse(input);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		throw new CadenceFileError(
			'invalid_data',
			'The Cadence project data is invalid.',
			issue ? `${issue.path.join('.')}: ${issue.message}` : undefined
		);
	}
	let bundle = parsed.data;
	if (bundle.screenplay.projectId !== bundle.manifest.projectId) {
		broken('The screenplay belongs to a different project.');
	}
	if (bundle.screenplay.title !== bundle.manifest.title) {
		broken('The project title and screenplay title do not match.');
	}
	if (bundle.screenplay.metadata.author !== bundle.manifest.author) {
		broken('The project author and screenplay author do not match.');
	}

	validateEntities(bundle);
	validateComments(bundle);
	validateHistory(bundle);

	const normalized = normalizeWorkspace(bundle.workspace, bundle.screenplay.elements);
	bundle = { ...bundle, workspace: normalized.workspace };
	return { bundle, warnings: normalized.warnings };
}
