import { z } from 'zod';
import { CARD_STATUSES, deriveScenes, type ScriptDocument } from '$lib/screenplay';
import { WRITING_MODES, type WritingMode } from '$lib/project/types';

export const WORKSPACE_SCHEMA_VERSION = 1;
/**
 * The panels that live beside the screenplay.
 *
 * Adding members is backwards compatible: a workspace saved before a view
 * existed simply never names it, and `activeView` still parses. Removing one
 * would not be, which is why nothing is ever removed from here casually.
 */
export const WORKSPACE_VIEWS = [
	'script',
	'outline',
	'characters',
	'locations',
	'notes',
	'history',
	'statistics',
	'runtime',
	'context',
	'props',
	'beats'
] as const;

export type WorkspaceView = (typeof WORKSPACE_VIEWS)[number];

/**
 * The wide surfaces, which take the body rather than the rail.
 *
 * A dependency graph or a pacing heatmap in a 340px column would be a diagram
 * of a diagram. These open where the screenplay is, and hand it straight back.
 */
export const STORY_DECK_VIEWS = [
	'graph',
	'dependencies',
	'pacing',
	'timeline',
	'threads',
	'branches',
	'query',
	'health'
] as const;

export type StoryDeckView = (typeof STORY_DECK_VIEWS)[number];

export const STORY_DECK_TITLES: Record<StoryDeckView, string> = {
	graph: 'Story Graph',
	dependencies: 'Dependencies',
	pacing: 'Pacing',
	timeline: 'Timeline',
	threads: 'Story Threads',
	branches: 'Branches',
	query: 'Story Inspector',
	health: 'Story Health'
};

const boundedId = z.string().min(1).max(160);

export const workspaceRecordSchema = z
	.object({
		projectId: boundedId,
		schemaVersion: z.literal(WORKSPACE_SCHEMA_VERSION).default(WORKSPACE_SCHEMA_VERSION),
		writingMode: z.enum(WRITING_MODES).default('bound'),
		activeSceneId: boundedId.nullable().default(null),
		activeElementId: boundedId.nullable().default(null),
		cursorOffset: z.number().int().nonnegative().default(0),
		zoom: z.number().finite().min(0.7).max(1.5).default(1),
		inspectorOpen: z.boolean().default(false),
		activeView: z.enum(WORKSPACE_VIEWS).default('script'),
		cardSegments: z.record(boundedId, z.array(boundedId).max(64)).default({}),
		cardStatusFilter: z.enum(CARD_STATUSES).nullable().default(null),
		cardDetailsOpen: z.boolean().default(false),
		cardNavigatorOpen: z.boolean().default(false),
		boundScrollTop: z.number().finite().nonnegative().default(0),
		cardScrollTop: z.number().finite().nonnegative().default(0),
		collapsedSceneIds: z.array(boundedId).max(10_000).default([]),
		/*
		 * Story-graph position. All four are defaulted so a workspace saved before
		 * the graph existed still parses, and the defaults describe what those
		 * workspaces were: sidecar showing, no deck open, main draft.
		 *
		 * The sidecar defaults to open because a writer who has never seen it
		 * cannot decide to open it; it is quiet enough to earn its place, and one
		 * click puts it away for good.
		 */
		sidecarOpen: z.boolean().default(true),
		deckView: z.enum(STORY_DECK_VIEWS).nullable().default(null),
		/** Null is the main draft. A branch id that no longer exists is cleared. */
		activeBranchId: boundedId.nullable().default(null),
		updatedAt: z.iso.datetime()
	})
	.strict();

export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;

export function createDefaultWorkspaceRecord(
	projectId: string,
	writingMode: WritingMode = 'bound',
	at = new Date().toISOString()
): WorkspaceRecord {
	return workspaceRecordSchema.parse({ projectId, writingMode, updatedAt: at });
}

/**
 * Restore only references that still exist in the canonical screenplay. Invalid
 * UI positions are recoverable state, so they are clamped instead of making a
 * project fail to open.
 */
export function clampWorkspaceRecord(
	raw: unknown,
	document: ScriptDocument,
	fallbackMode: WritingMode = 'bound'
): WorkspaceRecord {
	const candidate = workspaceRecordSchema.safeParse(raw);
	const base = candidate.success
		? candidate.data
		: createDefaultWorkspaceRecord(document.projectId, fallbackMode);
	const scenes = deriveScenes(document);
	const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));
	const elementById = new Map(document.elements.map((element) => [element.id, element]));
	const sceneByElementId = new Map<string, string>();
	for (const scene of scenes) {
		for (const elementId of scene.elementIds) sceneByElementId.set(elementId, scene.id);
	}
	const fallbackScene = scenes[0]?.id ?? null;
	let activeElementId =
		base.activeElementId && elementById.has(base.activeElementId) ? base.activeElementId : null;
	let activeSceneId: string | null;
	if (base.writingMode === 'cards') {
		const inferredSceneId = activeElementId
			? (sceneByElementId.get(activeElementId) ?? null)
			: null;
		activeSceneId =
			inferredSceneId ??
			(base.activeSceneId && sceneById.has(base.activeSceneId)
				? base.activeSceneId
				: fallbackScene);
		const scene = activeSceneId ? sceneById.get(activeSceneId) : undefined;
		if (!activeElementId || !scene?.elementIds.includes(activeElementId)) {
			activeElementId = scene?.headingElementId ?? null;
		}
	} else if (activeElementId) {
		activeSceneId = sceneByElementId.get(activeElementId) ?? null;
	} else {
		activeSceneId =
			base.activeSceneId && sceneById.has(base.activeSceneId) ? base.activeSceneId : fallbackScene;
		activeElementId = activeSceneId
			? (sceneById.get(activeSceneId)?.headingElementId ?? null)
			: (document.elements[0]?.id ?? null);
	}
	const activeElement = activeElementId ? elementById.get(activeElementId) : undefined;

	const cardSegments: Record<string, string[]> = {};
	for (const [sceneId, starts] of Object.entries(base.cardSegments)) {
		const targetScene = sceneById.get(sceneId);
		if (!targetScene) continue;
		const allowed = new Set(targetScene.elementIds.slice(1));
		const valid = starts.filter((id, index) => allowed.has(id) && starts.indexOf(id) === index);
		if (valid.length > 0) cardSegments[sceneId] = valid;
	}

	return workspaceRecordSchema.parse({
		...base,
		projectId: document.projectId,
		writingMode: base.writingMode ?? fallbackMode,
		activeSceneId,
		activeElementId,
		cursorOffset: Math.min(base.cursorOffset, activeElement?.text.length ?? 0),
		zoom: Math.min(1.5, Math.max(0.7, base.zoom)),
		cardSegments,
		collapsedSceneIds: base.collapsedSceneIds.filter(
			(id, index) => sceneById.has(id) && base.collapsedSceneIds.indexOf(id) === index
		),
		updatedAt: base.updatedAt
	});
}
