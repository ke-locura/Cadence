import { z } from 'zod';

/**
 * A beat: a piece of story the writer is developing.
 *
 * Beats are a separate entity from annotations, deliberately. An annotation is
 * a mark on the screenplay and cannot exist without it; a beat is an idea and
 * frequently exists before there is a screenplay to attach it to, and must
 * outlive the scene it eventually becomes.
 *
 * That last part is the whole design. `sceneId` is a reference, never
 * ownership: cutting a scene must not take the idea with it. A writer who
 * removes Scene 42 has decided that scene does not work, not that the thought
 * behind it was worthless, and software that deletes the thought along with
 * the scene is destroying the more valuable of the two.
 */

const id = z.string().min(1);
const isoDatetime = z.iso.datetime();

/**
 * Where a beat has got to.
 *
 * These are workflow states a writer already uses, not levels. Nothing here is
 * earned and nothing counts up: `CONFIRMED` describes the beat, not the person.
 */
export const BEAT_STATUSES = [
	'idea',
	'possible',
	'outlined',
	'confirmed',
	'written',
	'revised',
	'cut'
] as const;

export type BeatStatus = (typeof BEAT_STATUSES)[number];

export const BEAT_STATUS_LABELS: Record<BeatStatus, string> = {
	idea: 'Idea',
	possible: 'Possible',
	outlined: 'Outlined',
	confirmed: 'Confirmed',
	written: 'Written',
	revised: 'Revised',
	cut: 'Cut'
};

/**
 * Cut is a status; archived is a timestamp.
 *
 * They are different facts. A cut beat is a decision about the story and stays
 * on the board where the writer can see what they cut. An archived beat has
 * been put away and is out of sight. A beat can be cut without being archived,
 * which is exactly what a writer wants when they are still arguing with
 * themselves about it.
 */
export const BEAT_TITLE_MAX_LENGTH = 200;
export const BEAT_DESCRIPTION_MAX_LENGTH = 4_000;

export const beatSchema = z.object({
	id,
	projectId: id,
	title: z.string().trim().min(1, 'Give the beat a title.').max(BEAT_TITLE_MAX_LENGTH),
	description: z.string().max(BEAT_DESCRIPTION_MAX_LENGTH).default(''),
	status: z.enum(BEAT_STATUSES).default('idea'),
	/** Board colour. Null means the board decides from status. */
	color: z.string().max(40).nullable().default(null),
	tags: z.array(z.string().trim().min(1).max(60)).max(32).default([]),

	/**
	 * The scene this beat became, if it became one.
	 *
	 * A stable scene id, never a scene number: numbers are a rendering of
	 * position and change whenever the writer reorders anything. Null means the
	 * beat has not been written yet. A non-null id whose scene no longer exists
	 * means the scene was cut, which `resolveBeatSceneLink` reports as orphaned
	 * rather than treating as an error.
	 */
	sceneId: id.nullable().default(null),

	/** Stable ids into the canonical character and location data, not copies. */
	characterIds: z.array(id).max(64).default([]),
	locationIds: z.array(id).max(64).default([]),
	threadIds: z.array(id).max(32).default([]),

	/** Where the beat sits when the board is a list. */
	sortOrder: z.number().int().default(0),
	/** Where it sits when the board is a board. Null until it has been placed. */
	boardX: z.number().nullable().default(null),
	boardY: z.number().nullable().default(null),
	/** A visual grouping, distinct from a story thread. */
	groupId: id.nullable().default(null),

	/** The highlight or note this beat came from, when it came from one. */
	sourceAnnotationId: id.nullable().default(null),

	createdAt: isoDatetime,
	updatedAt: isoDatetime,
	/** Set when put away. Null for everything on the board. */
	archivedAt: isoDatetime.nullable().default(null)
});

export type Beat = z.infer<typeof beatSchema>;

export const createBeatInputSchema = z.object({
	projectId: id,
	title: z.string().trim().min(1, 'Give the beat a title.').max(BEAT_TITLE_MAX_LENGTH),
	description: z.string().max(BEAT_DESCRIPTION_MAX_LENGTH).optional().default(''),
	status: z.enum(BEAT_STATUSES).optional().default('idea'),
	color: z.string().max(40).nullable().optional().default(null),
	tags: z.array(z.string().trim().min(1).max(60)).max(32).optional().default([]),
	sceneId: id.nullable().optional().default(null),
	characterIds: z.array(id).max(64).optional().default([]),
	locationIds: z.array(id).max(64).optional().default([]),
	threadIds: z.array(id).max(32).optional().default([]),
	groupId: id.nullable().optional().default(null),
	sourceAnnotationId: id.nullable().optional().default(null),
	boardX: z.number().nullable().optional().default(null),
	boardY: z.number().nullable().optional().default(null)
});

export type CreateBeatInput = z.input<typeof createBeatInputSchema>;

/** A story thread: something the screenplay is following across its scenes. */
export const THREAD_TITLE_MAX_LENGTH = 120;

export const storyThreadSchema = z.object({
	id,
	projectId: id,
	title: z.string().trim().min(1, 'Name the thread.').max(THREAD_TITLE_MAX_LENGTH),
	description: z.string().max(2_000).default(''),
	color: z.string().max(40).nullable().default(null),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export type StoryThread = z.infer<typeof storyThreadSchema>;

/**
 * What happened when a beat looked for its scene.
 *
 * Explicit rather than a nullable scene, because "this beat was never written"
 * and "the scene this beat became has been cut" are different facts and the
 * interface says different things about them. Collapsing both to null would
 * lose the distinction the writer most needs.
 */
export type BeatSceneLink =
	| { linked: false; orphaned: false }
	| { linked: true; orphaned: false; sceneId: string }
	| { linked: false; orphaned: true; previousSceneId: string };

/** The beat has never been attached to a scene. */
export function isUnlinked(link: BeatSceneLink): boolean {
	return !link.linked && !link.orphaned;
}
