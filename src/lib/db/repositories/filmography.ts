// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Logic and doc blocks recovered verbatim from `chunks/db.js`. TypeScript
// signatures were erased by compilation and are re-derived from the schema in
// `$lib/craft/filmography` and from how the callers use these functions.

import { getDb } from '../cadence-db';
import {
	filmographyEntrySchema,
	sortFilmography,
	type FilmographyEntry,
	type ManualFilmographyInput
} from '$lib/craft/filmography';

/**
 * The key Dexie just assigned.
 *
 * `add` is typed `number | undefined` only because the schema marks `id`
 * optional, which is correct for an entry that has not been written yet. The
 * table is declared `++id`, so a completed insert always has a key, and the
 * throw is a guard against that assumption silently changing rather than a
 * condition expected to occur.
 */
function assignedId(id: number | undefined): number {
	if (id === undefined) throw new Error('Filmography insert returned no id.');
	return id;
}

/**
 * The filmography table.
 *
 * Cadence projects get one row each when they are completed; manual entries are
 * rows with no project behind them. Both live in the same table because they are
 * the same thing from the writer's side - work they have finished - and a shelf
 * that visually separated "real" entries from "the ones you typed in" would be
 * making a distinction the writer does not recognise.
 */
export async function listFilmography(): Promise<FilmographyEntry[]> {
	return sortFilmography(await getDb().filmography.toArray());
}

export async function findEntryForProject(
	projectId: string
): Promise<FilmographyEntry | undefined> {
	return getDb().filmography.where('projectId').equals(projectId).first();
}

/**
 * Write a project's entry, replacing the one already there.
 *
 * Idempotent by project id rather than by row id, so re-completing a screenplay
 * that was reopened and finished again updates its entry instead of shelving the
 * same title twice.
 */
export async function upsertProjectEntry(
	entry: Omit<FilmographyEntry, 'id' | 'isManual'> & { projectId: string }
): Promise<number> {
	const db = getDb();
	const parsed = filmographyEntrySchema.parse({ ...entry, isManual: false });
	const existing = await findEntryForProject(entry.projectId);
	if (existing?.id !== undefined) {
		await db.filmography.put({ ...parsed, id: existing.id });
		return existing.id;
	}
	return assignedId(await db.filmography.add(parsed));
}

/** Work written before Cadence, or elsewhere. */
export async function addManualEntry(input: ManualFilmographyInput): Promise<number> {
	const parsed = filmographyEntrySchema.parse({
		projectId: null,
		title: input.title,
		year: input.year,
		kind: input.kind,
		status: 'Completed',
		isManual: true,
		sortOrder: 0
	});
	return assignedId(await getDb().filmography.add(parsed));
}
