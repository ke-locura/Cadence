import { z } from 'zod';
import {
	buildDocument,
	deriveSceneRanges,
	deriveScenes,
	scriptDocumentSchema,
	sortElementsByPosition,
	estimateRuntime,
	type DerivedScene,
	type ScreenplayElement,
	type ScriptDocument
} from '$lib/screenplay';

/**
 * Narrative branching.
 *
 * A writer with an alternate ending should not have to keep Draft3_alt_FINAL.fdx
 * next to Draft3_final.fdx and remember which is which. A branch is that
 * alternate, held inside the project, named, and never overwriting the draft it
 * came from.
 *
 * Three rules make branching safe here.
 *
 * The main draft is not a branch. It stays exactly where it has always been -
 * the canonical row in the documents table - so every existing system that
 * reads a project's screenplay keeps reading the same bytes whether branches
 * exist or not. A branch is a separate row holding a whole alternate document.
 *
 * A merge copies scenes in one direction and never removes the branch. Bringing
 * Scene 47 into the main draft leaves the branch exactly as it was, because a
 * writer who takes one scene from an experiment has not finished with the
 * experiment.
 *
 * Nothing merges without a diff first. Every operation in this file is pure and
 * previewable: `diffBranch` produces what would change, `mergeScenes` produces
 * the document that would result, and the caller decides whether to store it.
 */

const id = z.string().min(1);
const isoDatetime = z.iso.datetime();

export const BRANCH_NAME_MAX_LENGTH = 120;

export const storyBranchSchema = z.object({
	id,
	projectId: id,
	name: z.string().trim().min(1, 'Name the branch.').max(BRANCH_NAME_MAX_LENGTH),
	description: z.string().max(2_000).default(''),
	/**
	 * The branch this one forked from, or null for a fork of the main draft.
	 * Kept as history: deleting a parent does not orphan the child's contents,
	 * which are a whole document in their own right.
	 */
	parentBranchId: id.nullable().default(null),
	/** The scene the writer was in when they branched. Context, not a boundary. */
	baseSceneId: id.nullable().default(null),
	/** Source document revision at the moment of the fork. */
	baseRevision: z.number().int().nonnegative().default(0),
	document: scriptDocumentSchema,
	createdAt: isoDatetime,
	updatedAt: isoDatetime,
	lastOpenedAt: isoDatetime.nullable().default(null)
});

export type StoryBranch = z.infer<typeof storyBranchSchema>;

/** The main draft, addressed the same way a branch is, so UI can treat them alike. */
export const MAIN_BRANCH_ID = null;
export type BranchId = string | null;

export function branchLabel(branch: StoryBranch | null): string {
	return branch ? branch.name : 'Main draft';
}

/* ---- diffing */

export type SceneChangeKind = 'added' | 'removed' | 'modified' | 'moved' | 'unchanged';

export interface SceneFieldChange {
	field: 'heading' | 'summary' | 'action' | 'dialogue' | 'characters' | 'status' | 'position';
	label: string;
	before: string;
	after: string;
}

export interface SceneDiff {
	sceneId: string;
	kind: SceneChangeKind;
	/** Heading as it reads in the branch, falling back to the base when removed. */
	heading: string;
	baseNumber: number | null;
	branchNumber: number | null;
	changes: SceneFieldChange[];
	/** Screen-time difference in seconds, branch minus base. */
	secondsDelta: number;
}

export interface BranchDiff {
	added: SceneDiff[];
	removed: SceneDiff[];
	modified: SceneDiff[];
	moved: SceneDiff[];
	unchanged: SceneDiff[];
	/** Everything except `unchanged`, in base-then-branch document order. */
	changed: SceneDiff[];
	baseRuntimeMinutes: number;
	branchRuntimeMinutes: number;
	basePages: number;
	branchPages: number;
	baseSceneCount: number;
	branchSceneCount: number;
}

interface SceneShape {
	scene: DerivedScene;
	elements: ScreenplayElement[];
	action: string;
	dialogue: string;
	seconds: number;
}

function textOf(elements: readonly ScreenplayElement[], types: readonly string[]): string {
	return elements
		.filter((element) => types.includes(element.type))
		.map((element) => element.text.trim())
		.filter((text) => text.length > 0)
		.join('\n');
}

/**
 * Per-scene screen time, using the canonical runtime engine on the scene's own
 * elements. Deliberately not a re-implementation: a branch comparison that
 * disagreed with the runtime panel about how long a scene plays would be worse
 * than no comparison at all.
 */
function sceneSeconds(document: ScriptDocument, elements: readonly ScreenplayElement[]): number {
	if (elements.length === 0) return 0;
	const slice: ScriptDocument = {
		...document,
		elements: elements.map((element, index) => ({ ...element, position: index }))
	};
	return estimateRuntime(slice).totalSeconds;
}

function shapeScenes(document: ScriptDocument): Map<string, SceneShape> {
	const scenes = deriveScenes(document);
	const ranges = deriveSceneRanges(document);
	const rangeById = new Map(ranges.map((range) => [range.id, range]));
	const shapes = new Map<string, SceneShape>();
	for (const scene of scenes) {
		const elements = [...(rangeById.get(scene.id)?.elements ?? [])];
		shapes.set(scene.id, {
			scene,
			elements,
			action: textOf(elements, ['action', 'shot', 'transition']),
			dialogue: textOf(elements, ['character', 'dialogue', 'parenthetical']),
			seconds: sceneSeconds(document, elements)
		});
	}
	return shapes;
}

function fieldChange(
	field: SceneFieldChange['field'],
	label: string,
	before: string | null,
	after: string | null
): SceneFieldChange | null {
	const a = (before ?? '').trim();
	const b = (after ?? '').trim();
	if (a === b) return null;
	return { field, label, before: a, after: b };
}

/**
 * Compare two screenplays scene by scene, by stable scene id.
 *
 * Matching by id rather than by heading text is what makes this a narrative
 * diff instead of a text diff: a scene whose heading was rewritten is the same
 * scene modified, not one scene removed and another added.
 */
export function diffBranch(base: ScriptDocument, branch: ScriptDocument): BranchDiff {
	const baseShapes = shapeScenes(base);
	const branchShapes = shapeScenes(branch);

	const added: SceneDiff[] = [];
	const removed: SceneDiff[] = [];
	const modified: SceneDiff[] = [];
	const moved: SceneDiff[] = [];
	const unchanged: SceneDiff[] = [];

	for (const [sceneId, branchShape] of branchShapes) {
		const baseShape = baseShapes.get(sceneId);
		if (!baseShape) {
			added.push({
				sceneId,
				kind: 'added',
				heading: branchShape.scene.heading,
				baseNumber: null,
				branchNumber: branchShape.scene.number,
				changes: [],
				secondsDelta: Math.round(branchShape.seconds)
			});
			continue;
		}

		const changes = [
			fieldChange('heading', 'Heading', baseShape.scene.heading, branchShape.scene.heading),
			fieldChange('summary', 'Synopsis', baseShape.scene.summary, branchShape.scene.summary),
			fieldChange('action', 'Action', baseShape.action, branchShape.action),
			fieldChange('dialogue', 'Dialogue', baseShape.dialogue, branchShape.dialogue),
			fieldChange(
				'characters',
				'Characters',
				baseShape.scene.characters.join(', '),
				branchShape.scene.characters.join(', ')
			),
			fieldChange('status', 'Status', baseShape.scene.status, branchShape.scene.status)
		].filter((change): change is SceneFieldChange => change !== null);

		const positionChanged = baseShape.scene.number !== branchShape.scene.number;
		const entry: SceneDiff = {
			sceneId,
			kind: changes.length > 0 ? 'modified' : positionChanged ? 'moved' : 'unchanged',
			heading: branchShape.scene.heading,
			baseNumber: baseShape.scene.number,
			branchNumber: branchShape.scene.number,
			changes,
			secondsDelta: Math.round(branchShape.seconds - baseShape.seconds)
		};
		if (positionChanged && changes.length > 0) {
			entry.changes = [
				...changes,
				{
					field: 'position',
					label: 'Position',
					before: `Scene ${baseShape.scene.number}`,
					after: `Scene ${branchShape.scene.number}`
				}
			];
		}

		if (entry.kind === 'modified') modified.push(entry);
		else if (entry.kind === 'moved') moved.push(entry);
		else unchanged.push(entry);
	}

	for (const [sceneId, baseShape] of baseShapes) {
		if (branchShapes.has(sceneId)) continue;
		removed.push({
			sceneId,
			kind: 'removed',
			heading: baseShape.scene.heading,
			baseNumber: baseShape.scene.number,
			branchNumber: null,
			changes: [],
			secondsDelta: -Math.round(baseShape.seconds)
		});
	}

	const baseRuntime = estimateRuntime(base);
	const branchRuntime = estimateRuntime(branch);

	const changed = [...added, ...removed, ...modified, ...moved].sort(
		(a, b) => (a.branchNumber ?? a.baseNumber ?? 0) - (b.branchNumber ?? b.baseNumber ?? 0)
	);

	return {
		added,
		removed,
		modified,
		moved,
		unchanged,
		changed,
		baseRuntimeMinutes: baseRuntime.minutes,
		branchRuntimeMinutes: branchRuntime.minutes,
		basePages: baseRuntime.pages,
		branchPages: branchRuntime.pages,
		baseSceneCount: baseShapes.size,
		branchSceneCount: branchShapes.size
	};
}

/* ---- merging */

export interface MergeResult {
	document: ScriptDocument;
	/** Scenes that replaced an existing scene of the same id. */
	replaced: string[];
	/** Scenes that did not exist in the target and were inserted. */
	inserted: string[];
	/** Scenes asked for that the source does not have. */
	missing: string[];
}

/**
 * Bring named scenes from one screenplay into another.
 *
 * A scene that exists in both is replaced wholesale, which is what "keep the
 * branch's version of Scene 47" means. A scene that exists only in the source
 * is inserted at the position its neighbours imply: after the nearest preceding
 * scene the target also has, so a run of new scenes lands in the order it was
 * written rather than all at the end.
 *
 * The target's other scenes are untouched, and the source document is never
 * modified. Element identities are preserved so annotations, beats and
 * dependencies anchored to the merged scene keep pointing at it.
 */
export function mergeScenes(
	target: ScriptDocument,
	source: ScriptDocument,
	sceneIds: readonly string[],
	timestamp = new Date().toISOString()
): MergeResult {
	const wanted = [...new Set(sceneIds)];
	const sourceRanges = deriveSceneRanges(source);
	const sourceById = new Map(sourceRanges.map((range) => [range.id, range]));
	const sourceOrder = sourceRanges.map((range) => range.id);

	const missing = wanted.filter((sceneId) => !sourceById.has(sceneId));
	const merging = wanted.filter((sceneId) => sourceById.has(sceneId));
	if (merging.length === 0) {
		return { document: target, replaced: [], inserted: [], missing };
	}

	// Merge in source order, so several new scenes keep their relative sequence.
	merging.sort((a, b) => sourceOrder.indexOf(a) - sourceOrder.indexOf(b));

	const replaced: string[] = [];
	const inserted: string[] = [];
	let elements = sortElementsByPosition(target.elements);

	for (const sceneId of merging) {
		const incoming = sourceById.get(sceneId)!.elements.map((element) => ({ ...element }));
		const ranges = deriveSceneRanges({ ...target, elements });
		const existing = ranges.find((range) => range.id === sceneId);

		if (existing) {
			elements = [
				...elements.slice(0, existing.startIndex),
				...incoming,
				...elements.slice(existing.endIndex)
			];
			replaced.push(sceneId);
			continue;
		}

		// Insert after the closest preceding source scene that the target has.
		const sourceIndex = sourceOrder.indexOf(sceneId);
		let insertionIndex = elements.length;
		for (let cursor = sourceIndex - 1; cursor >= 0; cursor -= 1) {
			const anchor = ranges.find((range) => range.id === sourceOrder[cursor]);
			if (anchor) {
				insertionIndex = anchor.endIndex;
				break;
			}
		}
		elements = [
			...elements.slice(0, insertionIndex),
			...incoming,
			...elements.slice(insertionIndex)
		];
		inserted.push(sceneId);
	}

	return {
		document: buildDocument(target, elements, timestamp),
		replaced,
		inserted,
		missing
	};
}

/** A branch's screenplay as it stands, ready to be edited or compared. */
export function branchDocument(branch: StoryBranch): ScriptDocument {
	return scriptDocumentSchema.parse(branch.document);
}
