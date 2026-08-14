import {
	collectCharacterUsage,
	deriveLocations,
	deriveScenes,
	estimateElementPages,
	isCharacterCue,
	sortElementsByPosition,
	type CharacterUsage,
	type DerivedLocation,
	type DerivedScene,
	type ScriptDocument
} from '$lib/screenplay';
import type { Beat, StoryThread } from '$lib/beats/types';
import type { ScriptComment } from '$lib/comments/types';
import {
	sameRef,
	storyRefKey,
	type LoreFact,
	type Prop,
	type SceneStateFact,
	type StoryDependency,
	type StoryEntityKind,
	type StoryRef
} from './types';
import { buildPacingProfile, type ScenePacing } from './pacing';

/**
 * The story graph index.
 *
 * Built from everything Cadence already stores, and owning none of it. Scenes,
 * characters and locations come from the canonical document; beats and threads
 * from their tables; notes, highlights and bookmarks from comments; props,
 * dependencies, lore and declared state from the story tables.
 *
 * The index exists so that a question like "where else does this character
 * appear" is a map lookup rather than a walk of the whole screenplay on every
 * keystroke. It is rebuilt when its inputs change, never on every edit - see
 * `StoryState`, which debounces the rebuild.
 */

export interface StoryGraphInput {
	document: ScriptDocument;
	beats: readonly Beat[];
	threads: readonly StoryThread[];
	annotations: readonly ScriptComment[];
	props: readonly Prop[];
	dependencies: readonly StoryDependency[];
	lore: readonly LoreFact[];
	sceneStates: readonly SceneStateFact[];
}

/** A resolved thing in the graph, with enough to render a row about it. */
export interface StoryNode {
	ref: StoryRef;
	kind: StoryEntityKind;
	title: string;
	subtitle: string;
	/** Where to go when the writer opens it, when that is a place in the script. */
	headingElementId: string | null;
}

export interface CharacterFacts {
	name: string;
	usage: CharacterUsage | null;
	sceneIds: string[];
	/** Scenes where this is the only speaking character. */
	aloneSceneIds: string[];
	dialogueCount: number;
	cueCount: number;
	words: number;
	/** Other characters they share scenes with, most-shared first. */
	relationships: Array<{ name: string; sharedScenes: number }>;
	beats: Beat[];
	notes: ScriptComment[];
	props: Prop[];
	lore: LoreFact[];
	firstSceneId: string | null;
	lastSceneId: string | null;
}

export interface LocationFacts {
	name: string;
	derived: DerivedLocation | null;
	sceneIds: string[];
	characters: Array<{ name: string; scenes: number }>;
	beats: Beat[];
	lore: LoreFact[];
	notes: ScriptComment[];
	props: Prop[];
	totalSeconds: number;
}

export interface SceneFacts {
	scene: DerivedScene;
	pacing: ScenePacing | null;
	beats: Beat[];
	threads: StoryThread[];
	notes: ScriptComment[];
	highlights: ScriptComment[];
	bookmarks: ScriptComment[];
	unresolvedNotes: number;
	props: Prop[];
	lore: LoreFact[];
	states: SceneStateFact[];
	/** Dependencies where this scene is the payoff or the dependent side. */
	incoming: StoryDependency[];
	/** Dependencies where this scene is the setup or the referring side. */
	outgoing: StoryDependency[];
}

export class StoryGraph {
	readonly document: ScriptDocument;
	readonly scenes: DerivedScene[];
	readonly locations: DerivedLocation[];
	readonly characters: CharacterUsage[];
	readonly beats: readonly Beat[];
	readonly threads: readonly StoryThread[];
	readonly annotations: readonly ScriptComment[];
	readonly props: readonly Prop[];
	readonly dependencies: readonly StoryDependency[];
	readonly lore: readonly LoreFact[];
	readonly sceneStates: readonly SceneStateFact[];
	readonly pacingScenes: ScenePacing[];

	private readonly sceneById = new Map<string, DerivedScene>();
	private readonly sceneByElementId = new Map<string, string>();
	private readonly pacingById = new Map<string, ScenePacing>();
	private readonly threadById = new Map<string, StoryThread>();
	private readonly beatsByScene = new Map<string, Beat[]>();
	private readonly annotationsByScene = new Map<string, ScriptComment[]>();
	private readonly dependenciesBySource = new Map<string, StoryDependency[]>();
	private readonly dependenciesByTarget = new Map<string, StoryDependency[]>();
	private readonly loreBySubject = new Map<string, LoreFact[]>();
	private readonly statesByScene = new Map<string, SceneStateFact[]>();
	private readonly propsByScene = new Map<string, Prop[]>();
	private readonly characterScenes = new Map<string, string[]>();
	private readonly characterWords = new Map<string, number>();
	private readonly characterCues = new Map<string, number>();

	constructor(input: StoryGraphInput) {
		this.document = input.document;
		this.beats = input.beats;
		this.threads = input.threads;
		this.annotations = input.annotations;
		this.props = input.props;
		this.dependencies = input.dependencies;
		this.lore = input.lore;
		this.sceneStates = input.sceneStates;

		const pages = estimateElementPages(input.document);
		this.scenes = deriveScenes(input.document, pages);
		this.locations = deriveLocations(input.document, this.scenes);
		this.characters = collectCharacterUsage(input.document);
		this.pacingScenes = buildPacingProfile(input.document).scenes;

		for (const scene of this.scenes) {
			this.sceneById.set(scene.id, scene);
			for (const elementId of scene.elementIds) this.sceneByElementId.set(elementId, scene.id);
			for (const name of scene.characters) {
				const list = this.characterScenes.get(name) ?? [];
				list.push(scene.id);
				this.characterScenes.set(name, list);
			}
		}
		for (const entry of this.pacingScenes) this.pacingById.set(entry.sceneId, entry);
		for (const thread of input.threads) this.threadById.set(thread.id, thread);

		// Dialogue words are counted once here rather than per lookup: the
		// character panel asks for them for every character in the cast.
		const ordered = sortElementsByPosition(input.document.elements);
		let speaker: string | null = null;
		for (const element of ordered) {
			if (isCharacterCue(element)) {
				speaker = element.metadata.name.trim().toUpperCase();
				if (speaker.length > 0) {
					this.characterCues.set(speaker, (this.characterCues.get(speaker) ?? 0) + 1);
				}
				continue;
			}
			if (element.type === 'dialogue' && speaker) {
				const words = element.text.trim().split(/\s+/u).filter(Boolean).length;
				this.characterWords.set(speaker, (this.characterWords.get(speaker) ?? 0) + words);
				continue;
			}
			if (element.type !== 'parenthetical') speaker = null;
		}

		for (const beat of input.beats) {
			if (!beat.sceneId) continue;
			const list = this.beatsByScene.get(beat.sceneId) ?? [];
			list.push(beat);
			this.beatsByScene.set(beat.sceneId, list);
		}

		for (const annotation of input.annotations) {
			const sceneId =
				annotation.sceneId ??
				(annotation.elementId ? (this.sceneByElementId.get(annotation.elementId) ?? null) : null);
			if (!sceneId) continue;
			const list = this.annotationsByScene.get(sceneId) ?? [];
			list.push(annotation);
			this.annotationsByScene.set(sceneId, list);
		}

		for (const dependency of input.dependencies) {
			const sourceKey = storyRefKey(dependency.source);
			const targetKey = storyRefKey(dependency.target);
			const outgoing = this.dependenciesBySource.get(sourceKey) ?? [];
			outgoing.push(dependency);
			this.dependenciesBySource.set(sourceKey, outgoing);
			const incoming = this.dependenciesByTarget.get(targetKey) ?? [];
			incoming.push(dependency);
			this.dependenciesByTarget.set(targetKey, incoming);
		}

		for (const fact of input.lore) {
			const key = storyRefKey(fact.subject);
			const list = this.loreBySubject.get(key) ?? [];
			list.push(fact);
			this.loreBySubject.set(key, list);
		}

		for (const state of input.sceneStates) {
			const list = this.statesByScene.get(state.sceneId) ?? [];
			list.push(state);
			this.statesByScene.set(state.sceneId, list);
		}

		for (const prop of input.props) {
			for (const appearance of prop.appearances) {
				const list = this.propsByScene.get(appearance.sceneId) ?? [];
				if (!list.includes(prop)) list.push(prop);
				this.propsByScene.set(appearance.sceneId, list);
			}
		}
	}

	/* ---- lookups */

	scene(sceneId: string | null): DerivedScene | null {
		return sceneId ? (this.sceneById.get(sceneId) ?? null) : null;
	}

	sceneOfElement(elementId: string | null): string | null {
		return elementId ? (this.sceneByElementId.get(elementId) ?? null) : null;
	}

	thread(threadId: string): StoryThread | null {
		return this.threadById.get(threadId) ?? null;
	}

	prop(propId: string): Prop | null {
		return this.props.find((candidate) => candidate.id === propId) ?? null;
	}

	beat(beatId: string): Beat | null {
		return this.beats.find((candidate) => candidate.id === beatId) ?? null;
	}

	loreFor(ref: StoryRef): LoreFact[] {
		return this.loreBySubject.get(storyRefKey(ref)) ?? [];
	}

	/** Live dependencies only: dismissed links are kept but not surfaced. */
	dependenciesFor(ref: StoryRef): { incoming: StoryDependency[]; outgoing: StoryDependency[] } {
		const key = storyRefKey(ref);
		const visible = (list: StoryDependency[] | undefined) =>
			(list ?? []).filter((dependency) => dependency.status !== 'dismissed');
		return {
			incoming: visible(this.dependenciesByTarget.get(key)),
			outgoing: visible(this.dependenciesBySource.get(key))
		};
	}

	/* ---- facts */

	sceneFacts(sceneId: string | null): SceneFacts | null {
		const scene = this.scene(sceneId);
		if (!scene || !sceneId) return null;
		const annotations = this.annotationsByScene.get(sceneId) ?? [];
		const notes = annotations.filter((entry) => entry.kind === 'note');
		const beats = this.beatsByScene.get(sceneId) ?? [];
		const threadIds = new Set(beats.flatMap((beat) => beat.threadIds));
		const links = this.dependenciesFor({ kind: 'scene', id: sceneId });
		return {
			scene,
			pacing: this.pacingById.get(sceneId) ?? null,
			beats,
			threads: [...threadIds]
				.map((threadId) => this.threadById.get(threadId))
				.filter((thread): thread is StoryThread => thread !== undefined),
			notes,
			highlights: annotations.filter((entry) => entry.kind === 'highlight'),
			bookmarks: annotations.filter((entry) => entry.kind === 'bookmark'),
			unresolvedNotes: notes.filter((entry) => entry.status === 'open').length,
			props: this.propsByScene.get(sceneId) ?? [],
			lore: this.loreFor({ kind: 'scene', id: sceneId }),
			states: this.statesByScene.get(sceneId) ?? [],
			incoming: links.incoming,
			outgoing: links.outgoing
		};
	}

	characterFacts(name: string): CharacterFacts {
		const canonical = name.trim().toUpperCase();
		const sceneIds = this.characterScenes.get(canonical) ?? [];
		const sceneSet = new Set(sceneIds);

		const shared = new Map<string, number>();
		const alone: string[] = [];
		for (const sceneId of sceneIds) {
			const scene = this.sceneById.get(sceneId);
			if (!scene) continue;
			const others = scene.characters.filter((other) => other !== canonical);
			if (others.length === 0) alone.push(sceneId);
			for (const other of others) shared.set(other, (shared.get(other) ?? 0) + 1);
		}

		return {
			name: canonical,
			usage: this.characters.find((entry) => entry.name === canonical) ?? null,
			sceneIds,
			aloneSceneIds: alone,
			dialogueCount: this.characters.find((entry) => entry.name === canonical)?.dialogueCount ?? 0,
			cueCount: this.characterCues.get(canonical) ?? 0,
			words: this.characterWords.get(canonical) ?? 0,
			relationships: [...shared.entries()]
				.map(([other, sharedScenes]) => ({ name: other, sharedScenes }))
				.sort((a, b) => b.sharedScenes - a.sharedScenes || a.name.localeCompare(b.name)),
			beats: this.beats.filter(
				(beat) =>
					beat.characterIds.includes(canonical) ||
					(beat.sceneId !== null && sceneSet.has(beat.sceneId))
			),
			notes: this.annotations.filter(
				(entry) =>
					entry.kind === 'note' &&
					entry.sceneId !== null &&
					sceneSet.has(entry.sceneId) &&
					entry.status === 'open'
			),
			props: this.props.filter((prop) => prop.owner === canonical),
			lore: this.loreFor({ kind: 'character', id: canonical }),
			firstSceneId: sceneIds[0] ?? null,
			lastSceneId: sceneIds.at(-1) ?? null
		};
	}

	locationFacts(name: string): LocationFacts {
		const canonical = name.trim().toUpperCase();
		const derived = this.locations.find((entry) => entry.name === canonical) ?? null;
		const sceneIds = derived?.sceneIds ?? [];
		const sceneSet = new Set(sceneIds);

		const characters = new Map<string, number>();
		let totalSeconds = 0;
		for (const sceneId of sceneIds) {
			const scene = this.sceneById.get(sceneId);
			totalSeconds += this.pacingById.get(sceneId)?.seconds ?? 0;
			for (const character of scene?.characters ?? []) {
				characters.set(character, (characters.get(character) ?? 0) + 1);
			}
		}

		return {
			name: canonical,
			derived,
			sceneIds,
			characters: [...characters.entries()]
				.map(([character, scenes]) => ({ name: character, scenes }))
				.sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name)),
			beats: this.beats.filter(
				(beat) =>
					beat.locationIds.includes(canonical) ||
					(beat.sceneId !== null && sceneSet.has(beat.sceneId))
			),
			lore: this.loreFor({ kind: 'location', id: canonical }),
			notes: this.annotations.filter(
				(entry) => entry.sceneId !== null && sceneSet.has(entry.sceneId) && entry.kind === 'note'
			),
			props: this.props.filter((prop) =>
				prop.appearances.some((appearance) => sceneSet.has(appearance.sceneId))
			),
			totalSeconds: Math.round(totalSeconds)
		};
	}

	/* ---- references */

	/** Resolve a reference into something displayable, or null if it is gone. */
	resolve(ref: StoryRef): StoryNode | null {
		switch (ref.kind) {
			case 'scene': {
				const scene = this.sceneById.get(ref.id);
				if (!scene) return null;
				return {
					ref,
					kind: 'scene',
					title: scene.heading,
					subtitle: `Scene ${scene.number} · p.${scene.page}`,
					headingElementId: scene.headingElementId
				};
			}
			case 'character': {
				const facts = this.characterFacts(ref.id);
				if (facts.sceneIds.length === 0 && !facts.usage) return null;
				return {
					ref,
					kind: 'character',
					title: ref.id,
					subtitle: `${facts.sceneIds.length} ${facts.sceneIds.length === 1 ? 'scene' : 'scenes'} · ${facts.dialogueCount} lines`,
					headingElementId: this.headingOf(facts.firstSceneId)
				};
			}
			case 'location': {
				const location = this.locations.find((entry) => entry.name === ref.id);
				if (!location) return null;
				return {
					ref,
					kind: 'location',
					title: location.name,
					subtitle: `${location.sceneCount} ${location.sceneCount === 1 ? 'scene' : 'scenes'}`,
					headingElementId: this.headingOf(location.sceneIds[0] ?? null)
				};
			}
			case 'prop': {
				const prop = this.prop(ref.id);
				if (!prop) return null;
				return {
					ref,
					kind: 'prop',
					title: prop.name,
					subtitle: `${prop.appearances.length} ${prop.appearances.length === 1 ? 'scene' : 'scenes'}`,
					headingElementId: this.headingOf(prop.appearances[0]?.sceneId ?? null)
				};
			}
			case 'beat': {
				const beat = this.beat(ref.id);
				if (!beat) return null;
				return {
					ref,
					kind: 'beat',
					title: beat.title,
					subtitle: beat.sceneId
						? (this.scene(beat.sceneId)?.heading ?? 'Scene removed')
						: 'Not yet written',
					headingElementId: this.headingOf(beat.sceneId)
				};
			}
			case 'thread': {
				const thread = this.threadById.get(ref.id);
				if (!thread) return null;
				const beats = this.beats.filter((beat) => beat.threadIds.includes(thread.id));
				return {
					ref,
					kind: 'thread',
					title: thread.title,
					subtitle: `${beats.length} ${beats.length === 1 ? 'beat' : 'beats'}`,
					headingElementId: null
				};
			}
			case 'lore': {
				const fact = this.lore.find((entry) => entry.id === ref.id);
				if (!fact) return null;
				return { ref, kind: 'lore', title: fact.title, subtitle: 'Lore', headingElementId: null };
			}
			default: {
				const annotation = this.annotations.find((entry) => entry.id === ref.id);
				if (!annotation) return null;
				return {
					ref,
					kind: ref.kind,
					title: annotation.label ?? annotation.body.slice(0, 60),
					subtitle: this.scene(annotation.sceneId)?.heading ?? 'Unanchored',
					headingElementId: this.headingOf(annotation.sceneId)
				};
			}
		}
	}

	headingOf(sceneId: string | null): string | null {
		return sceneId ? (this.sceneById.get(sceneId)?.headingElementId ?? null) : null;
	}

	/**
	 * Every place a thing is used.
	 *
	 * The screenplay equivalent of an IDE's Find References: not a text search,
	 * but the set of real connections the graph holds. A character's references
	 * are the scenes they speak in, the beats naming them, the props they own and
	 * the dependencies mentioning them - not every line containing their name.
	 */
	references(ref: StoryRef): StoryNode[] {
		const results: StoryNode[] = [];
		const push = (candidate: StoryRef) => {
			const node = this.resolve(candidate);
			if (node && !results.some((existing) => sameRef(existing.ref, node.ref))) results.push(node);
		};

		switch (ref.kind) {
			case 'character': {
				const facts = this.characterFacts(ref.id);
				for (const sceneId of facts.sceneIds) push({ kind: 'scene', id: sceneId });
				for (const beat of facts.beats) push({ kind: 'beat', id: beat.id });
				for (const prop of facts.props) push({ kind: 'prop', id: prop.id });
				break;
			}
			case 'location': {
				const facts = this.locationFacts(ref.id);
				for (const sceneId of facts.sceneIds) push({ kind: 'scene', id: sceneId });
				for (const beat of facts.beats) push({ kind: 'beat', id: beat.id });
				break;
			}
			case 'prop': {
				const prop = this.prop(ref.id);
				for (const appearance of prop?.appearances ?? []) {
					push({ kind: 'scene', id: appearance.sceneId });
				}
				if (prop?.owner) push({ kind: 'character', id: prop.owner });
				break;
			}
			case 'beat': {
				const beat = this.beat(ref.id);
				if (beat?.sceneId) push({ kind: 'scene', id: beat.sceneId });
				for (const threadId of beat?.threadIds ?? []) push({ kind: 'thread', id: threadId });
				for (const characterId of beat?.characterIds ?? []) {
					push({ kind: 'character', id: characterId });
				}
				break;
			}
			case 'thread': {
				for (const beat of this.beats.filter((entry) => entry.threadIds.includes(ref.id))) {
					push({ kind: 'beat', id: beat.id });
					if (beat.sceneId) push({ kind: 'scene', id: beat.sceneId });
				}
				break;
			}
			case 'scene': {
				const facts = this.sceneFacts(ref.id);
				for (const character of facts?.scene.characters ?? []) {
					push({ kind: 'character', id: character });
				}
				if (facts?.scene.location) push({ kind: 'location', id: facts.scene.location });
				for (const beat of facts?.beats ?? []) push({ kind: 'beat', id: beat.id });
				for (const thread of facts?.threads ?? []) push({ kind: 'thread', id: thread.id });
				for (const prop of facts?.props ?? []) push({ kind: 'prop', id: prop.id });
				break;
			}
			default:
				break;
		}

		const links = this.dependenciesFor(ref);
		for (const dependency of [...links.incoming, ...links.outgoing]) {
			push(sameRef(dependency.source, ref) ? dependency.target : dependency.source);
		}

		return results;
	}

	/**
	 * Which scenes would be affected if this one changed.
	 *
	 * Followed transitively, because a payoff that itself sets something up
	 * carries the consequence forward. Cycles are visited once.
	 */
	affectedBy(sceneId: string, depth = 3): StoryNode[] {
		const seen = new Set<string>([sceneId]);
		const results: StoryNode[] = [];
		let frontier: string[] = [sceneId];

		for (let level = 0; level < depth && frontier.length > 0; level += 1) {
			const next: string[] = [];
			for (const current of frontier) {
				const { outgoing, incoming } = this.dependenciesFor({ kind: 'scene', id: current });
				// A setup's dependents are its targets; a "depends on" edge means the
				// source needs the target, so its dependents are the sources.
				const dependents = [
					...outgoing.filter((edge) => edge.kind === 'setup').map((edge) => edge.target),
					...incoming.filter((edge) => edge.kind === 'depends_on').map((edge) => edge.source)
				];
				for (const dependent of dependents) {
					if (dependent.kind !== 'scene' || seen.has(dependent.id)) continue;
					seen.add(dependent.id);
					next.push(dependent.id);
					const node = this.resolve(dependent);
					if (node) results.push(node);
				}
			}
			frontier = next;
		}

		return results;
	}
}

/** Build a graph. Cheap enough to call on a debounce, not on every keystroke. */
export function buildStoryGraph(input: StoryGraphInput): StoryGraph {
	return new StoryGraph(input);
}
