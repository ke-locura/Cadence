import { beatsRepo, branchesRepo, commentsRepo, storyRepo } from '$lib/db';
import type { Beat, StoryThread } from '$lib/beats/types';
import type { ScriptComment } from '$lib/comments/types';
import type { ScriptDocument } from '$lib/screenplay';
import { getDb } from '$lib/db/cadence-db';
import { storyThreadSchema } from '$lib/beats/types';
import { buildStoryGraph, type StoryGraph } from '$lib/story/graph';
import { buildHealthReport, type HealthReport } from '$lib/story/health';
import { buildPacingProfile, type PacingProfile } from '$lib/story/pacing';
import type { StoryBranch } from '$lib/story/branches';
import type {
	CreateDependencyInput,
	CreateLoreFactInput,
	CreatePropInput,
	CreateSceneStateInput,
	DependencyStatus,
	LoreFact,
	Prop,
	PropAppearance,
	SceneStateFact,
	StoryDependency,
	StoryRef
} from '$lib/story/types';
import { generateId } from '$lib/util/id';
import { nowIso } from '$lib/util/time';
import { logInternalError, storageFailureMessage } from '$lib/util/logging';

/**
 * The story graph, as reactive state.
 *
 * This is the layer between the stores that own facts and the panels that draw
 * them. It holds no truth of its own: every array below is a copy read from a
 * repository, and every mutation goes back through that repository before the
 * copy is refreshed.
 *
 * The performance rule lives here. A graph rebuild walks the whole screenplay,
 * so the document is mirrored on a debounce rather than assigned on every
 * keystroke: typing stays at the speed of typing, and the graph catches up a
 * beat later. Everything downstream - the sidecar, the health report, the
 * pacing profile - derives from that mirrored document, so none of it can be
 * the thing that makes the editor feel slow.
 */

/** Long enough that a burst of typing produces one rebuild, short enough to feel live. */
const GRAPH_SYNC_DELAY_MS = 400;

export class StoryState {
	readonly projectId: string;

	/** A debounced mirror of the session's document. Never written by the editor directly. */
	document = $state<ScriptDocument>() as ScriptDocument;

	beats = $state<Beat[]>([]);
	threads = $state<StoryThread[]>([]);
	annotations = $state<ScriptComment[]>([]);
	props = $state<Prop[]>([]);
	dependencies = $state<StoryDependency[]>([]);
	lore = $state<LoreFact[]>([]);
	sceneStates = $state<SceneStateFact[]>([]);
	branches = $state<StoryBranch[]>([]);

	/** Null means the main draft. See `branches.ts` for why main is not a branch. */
	activeBranchId = $state<string | null>(null);

	loaded = $state(false);
	error = $state<string | null>(null);

	/**
	 * What the writer is currently looking at, as a graph reference.
	 *
	 * Set by the editor as the cursor moves, and by any panel that opens an
	 * object. One selection shared by the sidecar, the inspector and the graph,
	 * so all three are always talking about the same thing.
	 */
	selection = $state<StoryRef | null>(null);

	graph = $derived<StoryGraph>(
		buildStoryGraph({
			document: this.document,
			beats: this.beats,
			threads: this.threads,
			annotations: this.annotations,
			props: this.props,
			dependencies: this.dependencies,
			lore: this.lore,
			sceneStates: this.sceneStates
		})
	);

	health = $derived<HealthReport>(buildHealthReport(this.graph));
	pacing = $derived<PacingProfile>(buildPacingProfile(this.document));

	activeBranch = $derived<StoryBranch | null>(
		this.branches.find((branch) => branch.id === this.activeBranchId) ?? null
	);

	private syncTimer: ReturnType<typeof setTimeout> | null = null;
	private disposed = false;

	constructor(projectId: string, document: ScriptDocument) {
		this.projectId = projectId;
		this.document = document;
	}

	/**
	 * Mirror the canonical document into the graph, on a debounce.
	 *
	 * Called from an effect that tracks the session's document. The first
	 * document is assigned in the constructor, so the graph is never empty while
	 * the debounce is waiting.
	 */
	syncDocument(document: ScriptDocument): void {
		if (this.disposed) return;
		if (document === this.document) return;
		if (this.syncTimer) clearTimeout(this.syncTimer);
		this.syncTimer = setTimeout(() => {
			this.syncTimer = null;
			if (!this.disposed) this.document = document;
		}, GRAPH_SYNC_DELAY_MS);
	}

	/** Push the mirror forward now, for actions that must see the current text. */
	flushDocument(document: ScriptDocument): void {
		if (this.disposed) return;
		if (this.syncTimer) {
			clearTimeout(this.syncTimer);
			this.syncTimer = null;
		}
		this.document = document;
	}

	async load(): Promise<void> {
		try {
			const [beats, threads, annotations, story, branches] = await Promise.all([
				beatsRepo.listProjectBeats(this.projectId),
				this.loadThreads(),
				commentsRepo.listComments(this.projectId),
				storyRepo.loadStoryData(this.projectId),
				branchesRepo.listBranches(this.projectId)
			]);
			if (this.disposed) return;
			this.beats = beats;
			this.threads = threads;
			this.annotations = annotations;
			this.props = story.props;
			this.dependencies = story.dependencies;
			this.lore = story.lore;
			this.sceneStates = story.sceneStates;
			this.branches = branches;
			this.loaded = true;
			this.error = null;
		} catch (error) {
			logInternalError('story-load', error);
			this.error = storageFailureMessage(
				error,
				'The story graph could not be read from local storage.'
			);
		}
	}

	private async loadThreads(): Promise<StoryThread[]> {
		const stored = await getDb().threads.where('projectId').equals(this.projectId).toArray();
		return stored
			.map((thread) => storyThreadSchema.parse(thread))
			.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	}

	/* ---- selection */

	select(ref: StoryRef | null): void {
		this.selection = ref;
	}

	/* ---- props */

	async addProp(input: Omit<CreatePropInput, 'projectId'>): Promise<Prop | null> {
		return this.guard(async () => {
			const prop = await storyRepo.createProp({ ...input, projectId: this.projectId });
			this.props = [...this.props, prop].sort((a, b) => a.name.localeCompare(b.name));
			return prop;
		});
	}

	async updateProp(id: string, patch: storyRepo.PropPatch): Promise<void> {
		await this.guard(async () => {
			const next = await storyRepo.updateProp(id, patch);
			this.props = this.props
				.map((prop) => (prop.id === id ? next : prop))
				.sort((a, b) => a.name.localeCompare(b.name));
			return next;
		});
	}

	async setPropAppearance(propId: string, appearance: PropAppearance): Promise<void> {
		await this.guard(async () => {
			const next = await storyRepo.setPropAppearance(propId, appearance);
			this.props = this.props.map((prop) => (prop.id === propId ? next : prop));
			return next;
		});
	}

	async removePropAppearance(propId: string, sceneId: string): Promise<void> {
		await this.guard(async () => {
			const next = await storyRepo.removePropAppearance(propId, sceneId);
			this.props = this.props.map((prop) => (prop.id === propId ? next : prop));
			return next;
		});
	}

	async deleteProp(id: string): Promise<void> {
		await this.guard(async () => {
			await storyRepo.deleteProp(id);
			this.props = this.props.filter((prop) => prop.id !== id);
			return true;
		});
	}

	/* ---- dependencies */

	async addDependency(
		input: Omit<CreateDependencyInput, 'projectId'>
	): Promise<StoryDependency | null> {
		return this.guard(async () => {
			const dependency = await storyRepo.createDependency({
				...input,
				projectId: this.projectId
			});
			this.dependencies = [...this.dependencies, dependency];
			return dependency;
		});
	}

	async setDependencyStatus(id: string, status: DependencyStatus): Promise<void> {
		await this.guard(async () => {
			const next = await storyRepo.setDependencyStatus(id, status);
			this.dependencies = this.dependencies.map((entry) => (entry.id === id ? next : entry));
			return next;
		});
	}

	async updateDependency(id: string, patch: storyRepo.DependencyPatch): Promise<void> {
		await this.guard(async () => {
			const next = await storyRepo.updateDependency(id, patch);
			this.dependencies = this.dependencies.map((entry) => (entry.id === id ? next : entry));
			return next;
		});
	}

	async deleteDependency(id: string): Promise<void> {
		await this.guard(async () => {
			await storyRepo.deleteDependency(id);
			this.dependencies = this.dependencies.filter((entry) => entry.id !== id);
			return true;
		});
	}

	/* ---- lore */

	async addLoreFact(input: Omit<CreateLoreFactInput, 'projectId'>): Promise<LoreFact | null> {
		return this.guard(async () => {
			const fact = await storyRepo.createLoreFact({ ...input, projectId: this.projectId });
			this.lore = [...this.lore, fact];
			return fact;
		});
	}

	async deleteLoreFact(id: string): Promise<void> {
		await this.guard(async () => {
			await storyRepo.deleteLoreFact(id);
			this.lore = this.lore.filter((fact) => fact.id !== id);
			return true;
		});
	}

	/* ---- scene state */

	async addSceneState(
		input: Omit<CreateSceneStateInput, 'projectId'>
	): Promise<SceneStateFact | null> {
		return this.guard(async () => {
			const fact = await storyRepo.createSceneState({ ...input, projectId: this.projectId });
			this.sceneStates = [...this.sceneStates, fact];
			return fact;
		});
	}

	async deleteSceneState(id: string): Promise<void> {
		await this.guard(async () => {
			await storyRepo.deleteSceneState(id);
			this.sceneStates = this.sceneStates.filter((fact) => fact.id !== id);
			return true;
		});
	}

	/* ---- beats */

	async addBeat(title: string, sceneId: string | null = null): Promise<Beat | null> {
		return this.guard(async () => {
			const beat = await beatsRepo.createBeat({ projectId: this.projectId, title, sceneId });
			this.beats = [...this.beats, beat];
			return beat;
		});
	}

	async updateBeat(id: string, patch: beatsRepo.BeatPatch): Promise<void> {
		await this.guard(async () => {
			const next = await beatsRepo.updateBeat(id, patch);
			this.beats = this.beats.map((beat) => (beat.id === id ? next : beat));
			return next;
		});
	}

	async linkBeat(id: string, sceneId: string | null): Promise<void> {
		await this.guard(async () => {
			const next = sceneId
				? await beatsRepo.linkBeatToScene(id, sceneId)
				: await beatsRepo.unlinkBeatFromScene(id);
			this.beats = this.beats.map((beat) => (beat.id === id ? next : beat));
			return next;
		});
	}

	/* ---- threads */

	async addThread(title: string): Promise<StoryThread | null> {
		return this.guard(async () => {
			const timestamp = nowIso();
			const thread = storyThreadSchema.parse({
				id: generateId(),
				projectId: this.projectId,
				title,
				description: '',
				color: null,
				createdAt: timestamp,
				updatedAt: timestamp
			});
			await getDb().threads.add(thread);
			this.threads = [...this.threads, thread];
			return thread;
		});
	}

	async deleteThread(id: string): Promise<void> {
		await this.guard(async () => {
			await getDb().threads.delete(id);
			this.threads = this.threads.filter((thread) => thread.id !== id);
			// A thread going away must not take its beats with it: the beats are
			// ideas, and only their membership of this thread has ended.
			const affected = this.beats.filter((beat) => beat.threadIds.includes(id));
			for (const beat of affected) {
				await beatsRepo.updateBeat(beat.id, {
					threadIds: beat.threadIds.filter((threadId) => threadId !== id)
				});
			}
			if (affected.length > 0) this.beats = await beatsRepo.listProjectBeats(this.projectId);
			return true;
		});
	}

	/* ---- branches */

	async refreshBranches(): Promise<void> {
		await this.guard(async () => {
			this.branches = await branchesRepo.listBranches(this.projectId);
			return true;
		});
	}

	async createBranch(
		name: string,
		source: ScriptDocument,
		baseSceneId: string | null
	): Promise<StoryBranch | null> {
		return this.guard(async () => {
			const branch = await branchesRepo.createBranch({
				projectId: this.projectId,
				name,
				source,
				parentBranchId: this.activeBranchId,
				baseSceneId
			});
			this.branches = [...this.branches, branch];
			return branch;
		});
	}

	async deleteBranch(id: string): Promise<void> {
		await this.guard(async () => {
			await branchesRepo.deleteBranch(id);
			this.branches = this.branches.filter((branch) => branch.id !== id);
			if (this.activeBranchId === id) this.activeBranchId = null;
			return true;
		});
	}

	async saveBranchDocument(id: string, document: ScriptDocument): Promise<void> {
		await this.guard(async () => {
			const next = await branchesRepo.saveBranchDocument(id, document);
			this.branches = this.branches.map((branch) => (branch.id === id ? next : branch));
			return next;
		});
	}

	setActiveBranch(id: string | null): void {
		this.activeBranchId = id;
	}

	/** Refresh annotations after the notes panel has written one. */
	async refreshAnnotations(): Promise<void> {
		await this.guard(async () => {
			this.annotations = await commentsRepo.listComments(this.projectId);
			return true;
		});
	}

	/**
	 * Run a repository call, turning a storage failure into a message rather than
	 * an exception the panel would have to catch. Local-first software is allowed
	 * to fail to write; it is not allowed to lose what is on screen when it does.
	 */
	private async guard<T>(operation: () => Promise<T>): Promise<T | null> {
		if (this.disposed) return null;
		try {
			const result = await operation();
			this.error = null;
			return result;
		} catch (error) {
			logInternalError('story-write', error);
			this.error = storageFailureMessage(error, 'That change could not be saved locally.');
			return null;
		}
	}

	dispose(): void {
		if (this.syncTimer) {
			clearTimeout(this.syncTimer);
			this.syncTimer = null;
		}
		this.disposed = true;
	}
}
