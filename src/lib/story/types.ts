import { z } from 'zod';

/**
 * The story graph.
 *
 * Cadence already knows a great deal about a screenplay - scenes, characters,
 * locations, beats, threads, annotations - but each of those systems has known
 * it privately. The graph is the layer where they can refer to one another.
 *
 * The rule that makes this safe: the graph does not own anything. Scenes stay
 * derived from the canonical document, characters and locations stay derived
 * from the elements, beats and threads stay in their tables, annotations stay
 * in comments. What lives here is the small set of facts that has nowhere else
 * to live - props, explicit dependencies, writer-authored lore, declared scene
 * state, and branches - plus the references between all of them.
 *
 * Every relationship below is writer-authored or measurable. Nothing in this
 * file infers what a scene means, and nothing invents a connection the writer
 * did not make.
 */

const id = z.string().min(1);
const isoDatetime = z.iso.datetime();

/**
 * What a reference can point at.
 *
 * Scenes, characters and locations are addressed by their derived identity:
 * a scene by its stable scene id, a character and a location by canonical
 * upper-case name, because that is the only identity those two currently have
 * in the document. Everything else is addressed by its stored row id.
 */
export const STORY_ENTITY_KINDS = [
	'scene',
	'character',
	'location',
	'prop',
	'beat',
	'thread',
	'note',
	'highlight',
	'bookmark',
	'lore'
] as const;

export type StoryEntityKind = (typeof STORY_ENTITY_KINDS)[number];

export const STORY_ENTITY_LABELS: Record<StoryEntityKind, string> = {
	scene: 'Scene',
	character: 'Character',
	location: 'Location',
	prop: 'Prop',
	beat: 'Beat',
	thread: 'Thread',
	note: 'Note',
	highlight: 'Highlight',
	bookmark: 'Bookmark',
	lore: 'Lore'
};

/** A pointer into the graph: what kind of thing, and which one. */
export const storyRefSchema = z.object({
	kind: z.enum(STORY_ENTITY_KINDS),
	id: id.max(400)
});

export type StoryRef = z.infer<typeof storyRefSchema>;

export function storyRefKey(ref: StoryRef): string {
	return `${ref.kind}:${ref.id}`;
}

export function sameRef(a: StoryRef | null, b: StoryRef | null): boolean {
	if (!a || !b) return false;
	return a.kind === b.kind && a.id === b.id;
}

/* ---- props */

/**
 * A prop: an object the story cares about.
 *
 * Explicit, never inferred. Turning every noun in an action line into a prop
 * would fill the story graph with doorframes and coffee cups and bury the gun
 * that matters. A writer says "this is a prop", and from then on Cadence can
 * answer questions about it.
 *
 * Appearances are stored on the prop rather than derived from the text, for
 * the same reason: the word "key" appearing in a line is not evidence that
 * *the* key is in that scene.
 */
export const PROP_APPEARANCE_KINDS = [
	'introduced',
	'present',
	'used',
	'lost',
	'destroyed',
	'mentioned'
] as const;

export type PropAppearanceKind = (typeof PROP_APPEARANCE_KINDS)[number];

export const PROP_APPEARANCE_LABELS: Record<PropAppearanceKind, string> = {
	introduced: 'Introduced',
	present: 'Present',
	used: 'Used',
	lost: 'Lost',
	destroyed: 'Destroyed',
	mentioned: 'Mentioned'
};

export const propAppearanceSchema = z.object({
	sceneId: id,
	kind: z.enum(PROP_APPEARANCE_KINDS).default('present'),
	note: z.string().max(400).default('')
});

export type PropAppearance = z.infer<typeof propAppearanceSchema>;

export const PROP_NAME_MAX_LENGTH = 120;

export const propSchema = z.object({
	id,
	projectId: id,
	name: z.string().trim().min(1, 'Name the prop.').max(PROP_NAME_MAX_LENGTH),
	description: z.string().max(2_000).default(''),
	/** Canonical upper-case character name, when the prop belongs to someone. */
	owner: z.string().max(120).nullable().default(null),
	significance: z.string().max(2_000).default(''),
	appearances: z.array(propAppearanceSchema).max(400).default([]),
	tags: z.array(z.string().trim().min(1).max(60)).max(32).default([]),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export type Prop = z.infer<typeof propSchema>;

export const createPropInputSchema = z.object({
	projectId: id,
	name: z.string().trim().min(1, 'Name the prop.').max(PROP_NAME_MAX_LENGTH),
	description: z.string().max(2_000).optional().default(''),
	owner: z.string().max(120).nullable().optional().default(null),
	significance: z.string().max(2_000).optional().default(''),
	appearances: z.array(propAppearanceSchema).max(400).optional().default([]),
	tags: z.array(z.string().trim().min(1).max(60)).max(32).optional().default([])
});

export type CreatePropInput = z.input<typeof createPropInputSchema>;

/* ---- dependencies */

/**
 * A dependency between two things in the story.
 *
 * `setup` is the canonical direction: source sets something up, target pays it
 * off. `depends_on` reads the other way round - the source needs the target to
 * have happened - and `reference` is the neutral link for everything else.
 * Three kinds rather than one, because the interface says different sentences
 * about each and a writer scanning a list needs to see which is which.
 */
export const DEPENDENCY_KINDS = ['setup', 'depends_on', 'reference'] as const;
export type DependencyKind = (typeof DEPENDENCY_KINDS)[number];

export const DEPENDENCY_KIND_LABELS: Record<DependencyKind, string> = {
	setup: 'Setup → Payoff',
	depends_on: 'Depends on',
	reference: 'References'
};

/**
 * How a dependency is currently regarded.
 *
 * `active` is a live link. `intentional` means the writer has looked at a
 * warning and decided the break is deliberate - the link is kept, the warning
 * is not repeated. `dismissed` silences it entirely. Nothing here deletes the
 * dependency, because a writer who dismisses a warning has not said the
 * relationship never existed.
 */
export const DEPENDENCY_STATUSES = ['active', 'intentional', 'dismissed'] as const;
export type DependencyStatus = (typeof DEPENDENCY_STATUSES)[number];

export const storyDependencySchema = z.object({
	id,
	projectId: id,
	kind: z.enum(DEPENDENCY_KINDS).default('setup'),
	source: storyRefSchema,
	target: storyRefSchema,
	/** What the link is about: "the key", "John knows about the money". */
	label: z.string().trim().max(200).default(''),
	description: z.string().max(2_000).default(''),
	status: z.enum(DEPENDENCY_STATUSES).default('active'),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export type StoryDependency = z.infer<typeof storyDependencySchema>;

export const createDependencyInputSchema = z.object({
	projectId: id,
	kind: z.enum(DEPENDENCY_KINDS).optional().default('setup'),
	source: storyRefSchema,
	target: storyRefSchema,
	label: z.string().trim().max(200).optional().default(''),
	description: z.string().max(2_000).optional().default('')
});

export type CreateDependencyInput = z.input<typeof createDependencyInputSchema>;

/* ---- lore */

/**
 * A writer-authored fact about something in the story.
 *
 * The world layer. Cadence never writes one of these itself: an invented fact
 * about a character presented alongside real ones would be indistinguishable
 * from something the writer decided, which is the one thing a story tool must
 * never do.
 */
export const loreFactSchema = z.object({
	id,
	projectId: id,
	subject: storyRefSchema,
	title: z.string().trim().min(1, 'Give the fact a title.').max(200),
	body: z.string().max(4_000).default(''),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export type LoreFact = z.infer<typeof loreFactSchema>;

export const createLoreFactInputSchema = z.object({
	projectId: id,
	subject: storyRefSchema,
	title: z.string().trim().min(1, 'Give the fact a title.').max(200),
	body: z.string().max(4_000).optional().default('')
});

export type CreateLoreFactInput = z.input<typeof createLoreFactInputSchema>;

/* ---- scene state */

/**
 * Declared state at a scene.
 *
 * "JOHN: injured." "THE GUN: in John's possession." Explicit, writer-authored,
 * and never inferred. Cadence can compare two declarations and notice they
 * disagree; it cannot decide on its own that a character is still holding
 * something twenty pages later, and pretending otherwise would produce
 * confident nonsense.
 */
export const sceneStateFactSchema = z.object({
	id,
	projectId: id,
	sceneId: id,
	subject: storyRefSchema,
	/** Free text: the writer's own words for the state. */
	state: z.string().trim().min(1, 'Describe the state.').max(200),
	/**
	 * Whether the subject is present in the world at this point. Used by the
	 * continuity check, which is the only place it means anything.
	 */
	availability: z.enum(['unspecified', 'available', 'gone']).default('unspecified'),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export type SceneStateFact = z.infer<typeof sceneStateFactSchema>;

export const createSceneStateInputSchema = z.object({
	projectId: id,
	sceneId: id,
	subject: storyRefSchema,
	state: z.string().trim().min(1, 'Describe the state.').max(200),
	availability: z.enum(['unspecified', 'available', 'gone']).optional().default('unspecified')
});

export type CreateSceneStateInput = z.input<typeof createSceneStateInputSchema>;
