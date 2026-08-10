// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

/**
 * A body of work, not a profile.
 *
 * The filmography is the answer to "what have I written", and the distinction
 * from an achievements page is the entire point: it lists screenplays, with the
 * facts about each one that a writer would actually put on a CV. There is no
 * total, no rank, no completion percentage and nothing comparing one entry to
 * another.
 *
 * Manual entries exist because a writer's filmography did not begin when they
 * installed Cadence. A shelf that silently omits the three scripts they wrote
 * before this year is not their body of work, and they will not trust it.
 */

import { z } from 'zod';
import { PRODUCTION_STAGES } from './stages';

const isoDatetime = z.iso.datetime();

/** What the writer says a manual entry is. Cadence projects say for themselves. */
export const FILMOGRAPHY_KINDS = ['screenplay', 'feature', 'short', 'television', 'other'] as const;

export type FilmographyKind = (typeof FILMOGRAPHY_KINDS)[number];

export const FILMOGRAPHY_KIND_LABELS: Record<FilmographyKind, string> = {
	screenplay: 'Screenplay',
	feature: 'Feature',
	short: 'Short',
	television: 'Television',
	other: 'Other'
};

export const filmographyEntrySchema = z.object({
	/** Assigned by Dexie. Absent on a record that has not been written yet. */
	id: z.number().int().positive().optional(),
	/** Null for work written outside Cadence. */
	projectId: z.string().min(1).nullable().default(null),
	title: z.string().trim().min(1).max(160),
	genre: z.string().trim().max(80).nullable().default(null),
	kind: z.enum(FILMOGRAPHY_KINDS).default('screenplay'),
	/** Estimated minutes, from the runtime engine for Cadence projects. */
	runtime: z.number().nonnegative().nullable().default(null),
	pages: z.number().int().nonnegative().nullable().default(null),
	completedAt: isoDatetime.nullable().default(null),
	/** Year, for manual entries where a full date would be invented. */
	year: z.number().int().min(1888).max(2200).nullable().default(null),
	stage: z.enum(PRODUCTION_STAGES).nullable().default(null),
	revisionCount: z.number().int().nonnegative().nullable().default(null),
	/** Minutes at the desk, summed from writing sessions. Null when untracked. */
	writingDuration: z.number().nonnegative().nullable().default(null),
	status: z.string().min(1).default('Completed'),
	isManual: z.boolean().default(false),
	sortOrder: z.number().int().default(0)
});

export type FilmographyEntry = z.infer<typeof filmographyEntrySchema>;

export const manualFilmographyInputSchema = z.object({
	title: z
		.string()
		.trim()
		.min(1, 'Enter a title.')
		.max(160, `Keep the title under 160 characters.`),
	year: z
		.number({ error: 'Enter a year.' })
		.int()
		.min(1888, 'Enter a four-digit year.')
		.max(2200, 'Enter a four-digit year.')
		.nullable(),
	kind: z.enum(FILMOGRAPHY_KINDS)
});

export type ManualFilmographyInput = z.infer<typeof manualFilmographyInputSchema>;

/**
 * Newest first, and entries without a date last.
 *
 * A filmography reads backwards from the most recent work, the way a CV does.
 * Undated manual entries sink rather than sorting as though they were written in
 * 1970, which is what an epoch fallback would do.
 */
export function sortFilmography(entries: FilmographyEntry[]): FilmographyEntry[] {
	const when = (entry: FilmographyEntry): number => {
		if (entry.completedAt) {
			const parsed = Date.parse(entry.completedAt);
			if (!Number.isNaN(parsed)) return parsed;
		}
		if (entry.year !== null) return Date.UTC(entry.year, 11, 31);
		return Number.NEGATIVE_INFINITY;
	};
	return [...entries].sort((a, b) => when(b) - when(a) || a.sortOrder - b.sortOrder);
}

/** The year a card shows, from whichever field the entry actually has. */
export function filmographyYear(entry: FilmographyEntry): string {
	if (entry.year !== null) return String(entry.year);
	if (!entry.completedAt) return '';
	const parsed = new Date(entry.completedAt);
	return Number.isNaN(parsed.getTime()) ? '' : String(parsed.getUTCFullYear());
}

/** Minutes as hours and minutes, for durations long enough to need them. */
export function writingDurationLabel(minutes: number | null): string | null {
	if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null;
	const whole = Math.round(minutes);
	if (whole < 60) return `${whole} min`;
	const hours = Math.floor(whole / 60);
	const rest = whole % 60;
	return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}
