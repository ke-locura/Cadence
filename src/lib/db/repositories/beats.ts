import { getDb } from '../cadence-db';
import {
	beatSchema,
	createBeatInputSchema,
	type Beat,
	type BeatSceneLink,
	type BeatStatus,
	type CreateBeatInput
} from '$lib/beats/types';
import { deriveScenes, type ScriptDocument } from '$lib/screenplay';
import { generateId } from '$lib/util/id';

/**
 * Beats, and the one rule that matters.
 *
 * A beat references a scene by stable id and never owns it. Nothing in this
 * file deletes a beat because a scene went away, and `resolveBeatSceneLink` is
 * the only place that decides what a reference currently means.
 */

function nowIso(): string {
	return new Date().toISOString();
}

export async function createBeat(input: CreateBeatInput): Promise<Beat> {
	const validated = createBeatInputSchema.parse(input);
	const db = getDb();
	const timestamp = nowIso();

	// Appended to the end of the project's beats unless the caller places it.
	const existing = await db.beats.where('projectId').equals(validated.projectId).count();

	const beat = beatSchema.parse({
		...validated,
		id: generateId(),
		sortOrder: existing,
		createdAt: timestamp,
		updatedAt: timestamp,
		archivedAt: null
	});
	await db.beats.add(beat);
	return beat;
}

export async function getBeat(id: string): Promise<Beat | undefined> {
	const stored = await getDb().beats.get(id);
	return stored ? beatSchema.parse(stored) : undefined;
}

/** Fields a writer may change. Identity and timestamps are not among them. */
export type BeatPatch = Partial<
	Pick<
		Beat,
		| 'title'
		| 'description'
		| 'status'
		| 'color'
		| 'tags'
		| 'characterIds'
		| 'locationIds'
		| 'threadIds'
		| 'groupId'
		| 'sortOrder'
		| 'boardX'
		| 'boardY'
	>
>;

export async function updateBeat(id: string, patch: BeatPatch): Promise<Beat> {
	const db = getDb();
	return db.transaction('rw', db.beats, async () => {
		const existing = await requireBeat(id);
		const next = beatSchema.parse({ ...existing, ...patch, updatedAt: nowIso() });
		await db.beats.put(next);
		return next;
	});
}

async function requireBeat(id: string): Promise<Beat> {
	const beat = await getBeat(id);
	if (!beat) throw new Error('That beat could not be found.');
	return beat;
}

export async function deleteBeat(id: string): Promise<void> {
	await getDb().beats.delete(id);
}

/**
 * Put a beat away without losing it.
 *
 * Distinct from `cut`, which is a status describing the story. Archiving is
 * about the board being tidy; cutting is a decision about the screenplay, and a
 * writer often wants to see what they cut.
 */
export async function archiveBeat(id: string): Promise<Beat> {
	const db = getDb();
	return db.transaction('rw', db.beats, async () => {
		const existing = await requireBeat(id);
		const next = beatSchema.parse({ ...existing, archivedAt: nowIso(), updatedAt: nowIso() });
		await db.beats.put(next);
		return next;
	});
}

export async function restoreBeat(id: string): Promise<Beat> {
	const db = getDb();
	return db.transaction('rw', db.beats, async () => {
		const existing = await requireBeat(id);
		const next = beatSchema.parse({ ...existing, archivedAt: null, updatedAt: nowIso() });
		await db.beats.put(next);
		return next;
	});
}

export interface ListBeatsOptions {
	/** Archived beats are excluded unless asked for. */
	includeArchived?: boolean;
	status?: BeatStatus;
	sceneId?: string | null;
}

export async function listProjectBeats(
	projectId: string,
	options: ListBeatsOptions = {}
): Promise<Beat[]> {
	const stored = await getDb().beats.where('projectId').equals(projectId).toArray();
	return stored
		.map((beat) => beatSchema.parse(beat))
		.filter((beat) => options.includeArchived === true || beat.archivedAt === null)
		.filter((beat) => options.status === undefined || beat.status === options.status)
		.filter((beat) => options.sceneId === undefined || beat.sceneId === options.sceneId)
		.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

/** The beats a scene became, for the outline's per-scene indicator. */
export async function listSceneBeats(projectId: string, sceneId: string): Promise<Beat[]> {
	return listProjectBeats(projectId, { sceneId });
}

export async function listArchivedBeats(projectId: string): Promise<Beat[]> {
	const stored = await getDb().beats.where('projectId').equals(projectId).toArray();
	return stored
		.map((beat) => beatSchema.parse(beat))
		.filter((beat) => beat.archivedAt !== null)
		.sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
}

export async function linkBeatToScene(id: string, sceneId: string): Promise<Beat> {
	const db = getDb();
	return db.transaction('rw', db.beats, async () => {
		const existing = await requireBeat(id);
		const next = beatSchema.parse({ ...existing, sceneId, updatedAt: nowIso() });
		await db.beats.put(next);
		return next;
	});
}

export async function unlinkBeatFromScene(id: string): Promise<Beat> {
	const db = getDb();
	return db.transaction('rw', db.beats, async () => {
		const existing = await requireBeat(id);
		const next = beatSchema.parse({ ...existing, sceneId: null, updatedAt: nowIso() });
		await db.beats.put(next);
		return next;
	});
}

/**
 * What a beat's scene reference currently means.
 *
 * Three answers, and the third is the reason this function exists. A beat with
 * no `sceneId` was never written. A beat whose scene is present is linked. A
 * beat whose scene id no longer appears in the screenplay is orphaned, and
 * orphaned is not an error state - it is a beat whose scene the writer cut, and
 * the idea is still worth having.
 *
 * Matching is by stable id only. A recreated scene with the same heading is a
 * different scene, and silently reattaching to it would be the software
 * guessing at authorial intent. The writer relinks explicitly.
 */
export function resolveBeatSceneLink(beat: Beat, document: ScriptDocument): BeatSceneLink {
	if (beat.sceneId === null) return { linked: false, orphaned: false };

	const exists = deriveScenes(document).some((scene) => scene.id === beat.sceneId);
	return exists
		? { linked: true, orphaned: false, sceneId: beat.sceneId }
		: { linked: false, orphaned: true, previousSceneId: beat.sceneId };
}

/** Beats whose scene has been cut, so the desk can surface them together. */
export function orphanedBeats(beats: readonly Beat[], document: ScriptDocument): Beat[] {
	const sceneIds = new Set(deriveScenes(document).map((scene) => scene.id));
	return beats.filter((beat) => beat.sceneId !== null && !sceneIds.has(beat.sceneId));
}

/** Beats that have never become a scene. */
export function unlinkedBeats(beats: readonly Beat[]): Beat[] {
	return beats.filter((beat) => beat.sceneId === null);
}

/**
 * Move a beat to a new position in the project's order.
 *
 * The whole list is renumbered inside one transaction so the order stays dense
 * and two beats can never claim the same position.
 */
export async function reorderBeat(
	projectId: string,
	id: string,
	targetIndex: number
): Promise<Beat[]> {
	const db = getDb();
	return db.transaction('rw', db.beats, async () => {
		const beats = await listProjectBeats(projectId, { includeArchived: true });
		const from = beats.findIndex((beat) => beat.id === id);
		if (from === -1) throw new Error('That beat could not be found.');

		const [moved] = beats.splice(from, 1);
		beats.splice(Math.max(0, Math.min(beats.length, targetIndex)), 0, moved);

		const timestamp = nowIso();
		const renumbered = beats.map((beat, index) =>
			beatSchema.parse({ ...beat, sortOrder: index, updatedAt: timestamp })
		);
		await db.beats.bulkPut(renumbered);
		return renumbered;
	});
}

/** Place a beat on the freeform board. */
export async function moveBeat(id: string, boardX: number, boardY: number): Promise<Beat> {
	return updateBeat(id, { boardX, boardY });
}
