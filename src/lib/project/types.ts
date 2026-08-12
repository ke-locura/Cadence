import { z } from 'zod';
import { PRODUCTION_STAGES } from '$lib/craft/stages';
import {
	craftLogEntrySchema,
	draftBaselineSchema,
	stageHistoryEntrySchema
} from '$lib/craft/types';

/**
 * The writing type a project is. This is the canonical discriminator: it decides
 * which workspace a project opens into, which editor schema applies, and which
 * export formats are offered. It is chosen at creation and never inferred from
 * the route, the title, or the file name.
 */
export const PROJECT_TYPES = ['screenplay', 'novel'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_META: Record<
	ProjectType,
	{ label: string; description: string; workspaceSegment: string }
> = {
	screenplay: {
		label: 'Screenplay',
		description: 'Plan scenes on cards, then draft and format the script.',
		workspaceSegment: 'screenplay'
	},
	novel: {
		label: 'Novel',
		description: 'Organise chapters and write the manuscript.',
		workspaceSegment: 'novel'
	}
};

/** Screenplay sub-types. Only meaningful when `projectType` is 'screenplay'. */
export const PROJECT_FORMATS = ['blank', 'feature', 'tv_episode', 'short_film'] as const;
export type ProjectFormat = (typeof PROJECT_FORMATS)[number];

export const PROJECT_STATUSES = ['draft', 'in-revision', 'complete'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/**
 * Bound Script edits the canonical screenplay. Scene Cards edit outline
 * metadata linked to those screenplay scenes by stable scene IDs.
 */
export const WRITING_MODES = ['bound', 'cards'] as const;
export type WritingMode = (typeof WRITING_MODES)[number];

export const WRITING_MODE_META: Record<WritingMode, { label: string; description: string }> = {
	bound: {
		label: 'Bound Script',
		description: 'Write in one continuous screenplay.'
	},
	cards: {
		label: 'Scene Cards',
		description: 'Outline one scene at a time.'
	}
};

export const PROJECT_TITLE_MAX_LENGTH = 120;
export const PROJECT_AUTHOR_MAX_LENGTH = 120;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 500;

export const createProjectInputSchema = z.object({
	title: z
		.string()
		.trim()
		.min(1, 'Enter a project title.')
		.max(PROJECT_TITLE_MAX_LENGTH, `Keep the title under ${PROJECT_TITLE_MAX_LENGTH} characters.`),
	author: z
		.string()
		.trim()
		.max(
			PROJECT_AUTHOR_MAX_LENGTH,
			`Keep the author name under ${PROJECT_AUTHOR_MAX_LENGTH} characters.`
		)
		.optional(),
	projectType: z.enum(PROJECT_TYPES).default('screenplay'),
	description: z
		.string()
		.trim()
		.max(
			PROJECT_DESCRIPTION_MAX_LENGTH,
			`Keep the description under ${PROJECT_DESCRIPTION_MAX_LENGTH} characters.`
		)
		.default(''),
	format: z.enum(PROJECT_FORMATS),
	writingMode: z.enum(WRITING_MODES).default('bound'),
	status: z.enum(PROJECT_STATUSES).optional()
});

/**
 * Parse an untrusted `?type=` query value. Returns null rather than guessing, so
 * a malformed link lands on the chooser instead of silently creating the wrong
 * kind of project.
 */
export function parseProjectType(raw: string | null | undefined): ProjectType | null {
	const candidate = PROJECT_TYPES.find((type) => type === raw);
	return candidate ?? null;
}

export type ValidatedCreateProjectInput = z.infer<typeof createProjectInputSchema>;

const isoDatetime = z.iso.datetime();

/**
 * Canonical, persisted project record. `writingMode` defaults to `'bound'` so
 * projects saved before Scene Cards existed keep opening the way they
 * always have.
 */
export const projectSchema = z.object({
	id: z.string().min(1),
	title: z.string().min(1),
	/**
	 * Defaulted rather than required so every project row written before this
	 * field existed still parses. Those rows are all screenplays, which is why
	 * the default is safe and why no data migration is needed to read them.
	 *
	 * A value outside `PROJECT_TYPES` fails the parse instead of being coerced.
	 * That is deliberate: a row Cadence cannot open is quarantined byte-for-byte
	 * in IndexedDB rather than silently rewritten to a type its data does not
	 * match. Removing a type from the union therefore preserves data instead of
	 * converting it.
	 */
	projectType: z.enum(PROJECT_TYPES).default('screenplay'),
	description: z.string().max(PROJECT_DESCRIPTION_MAX_LENGTH).default(''),
	format: z.enum(PROJECT_FORMATS),
	status: z.enum(PROJECT_STATUSES),
	writingMode: z.enum(WRITING_MODES).default('bound'),
	createdAt: isoDatetime,
	updatedAt: isoDatetime,
	lastOpenedAt: isoDatetime.nullable(),
	documentId: z.string().min(1),
	pageCount: z.number().int().nonnegative(),
	estimatedRuntimeMinutes: z.number().nonnegative(),
	/**
	 * Library lifecycle, as timestamps rather than booleans so the shelf can say
	 * *when* something was set aside, and so "pinned" can mean "most recently
	 * pinned first". All three default to null: every row written before the
	 * shelf existed is an ordinary active project, which is simply true.
	 *
	 * Trash and archive are independent axes deliberately. Trashing an archived
	 * project must remember it was archived, so restoring it puts it back on
	 * the shelf it came from rather than resurfacing it in the active library.
	 */
	pinnedAt: isoDatetime.nullable().default(null),
	archivedAt: isoDatetime.nullable().default(null),
	trashedAt: isoDatetime.nullable().default(null),

	/*
	 * The production journey.
	 *
	 * Every one of these fields is defaulted, without exception, because a stored
	 * schema that gains a required field makes every project saved before it
	 * unreadable. Schema version 6 backfills the same values physically so
	 * `productionStage` can be indexed and queried; these defaults are what let a
	 * row written by version 5 parse in the meantime, and they agree with the
	 * backfill exactly.
	 *
	 * The stage is a description of what the pages currently are, not a rank, so
	 * a project that has never been assessed is at `concept` rather than at some
	 * "unset" value the craft layer would then have to special-case.
	 */
	productionStage: z.enum(PRODUCTION_STAGES).default('concept'),
	stageHistory: z.array(stageHistoryEntrySchema).default([]),
	craftLog: z.array(craftLogEntrySchema).default([]),
	/** Openings, not elapsed hours. See `startProjectSession`. */
	sessionCount: z.number().int().nonnegative().default(0),
	draftBaseline: draftBaselineSchema.nullable().default(null),
	isLocked: z.boolean().default(false),
	isCompleted: z.boolean().default(false),
	/**
	 * Insights stay off until asked for. Observations about how someone writes
	 * are something a writer opts into, not something switched on for them.
	 */
	enableInsights: z.boolean().default(false),
	/**
	 * The filmography row this project was shelved as, if it has been completed.
	 * A number because Dexie assigns filmography ids with `++id`.
	 */
	filmographyEntryId: z.number().int().positive().nullable().default(null)
});

export type Project = z.infer<typeof projectSchema>;

export const projectNoteSchema = z.object({
	id: z.string().min(1),
	projectId: z.string().min(1),
	body: z.string(),
	updatedAt: isoDatetime
});

export type ProjectNote = z.infer<typeof projectNoteSchema>;

type FormatMeta = { label: string; note: string | null };

/** Names the template being chosen. Used where the writer picks a format. */
export const formatMeta: Record<ProjectFormat, FormatMeta> = {
	blank: { label: 'Blank Screenplay', note: null },
	feature: { label: 'Feature Film', note: null },
	tv_episode: { label: 'TV Episode', note: null },
	short_film: { label: 'Short Film', note: null }
};

/**
 * Names what a project *is*, for dashboard cards and rows. Deliberately shorter
 * than `formatMeta`, which names the template a writer picks: a card reading
 * "Blank Screenplay" would describe how the project started rather than what it
 * now contains.
 */
export const formatCardLabel: Record<ProjectFormat, string> = {
	blank: 'Screenplay',
	feature: 'Feature',
	tv_episode: 'TV Pilot',
	short_film: 'Short Film'
};

export type StatusBadgeVariant = 'neutral' | 'purple' | 'success' | 'warning' | 'danger';

export const statusMeta: Record<ProjectStatus, { label: string; badge: StatusBadgeVariant }> = {
	draft: { label: 'Draft', badge: 'neutral' },
	'in-revision': { label: 'In revision', badge: 'warning' },
	complete: { label: 'Complete', badge: 'success' }
};

/** Human-readable runtime label, e.g. "112 min". */
export function runtimeLabel(minutes: number): string {
	return `${Math.max(0, Math.round(minutes))} min`;
}

/** Relative time label for display, e.g. "2 hours ago". */
export function relativeTime(iso: string | null, now = Date.now()): string {
	if (!iso) return 'Never';
	const then = Date.parse(iso);
	if (Number.isNaN(then)) return 'Unknown';
	const seconds = Math.round((now - then) / 1000);
	if (seconds < 45) return 'Just now';
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
	const days = Math.round(hours / 24);
	if (days === 1) return 'Yesterday';
	if (days < 7) return `${days} days ago`;
	const weeks = Math.round(days / 7);
	if (weeks < 5) return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
	const months = Math.round(days / 30);
	if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
	const years = Math.round(days / 365);
	return `${years} year${years === 1 ? '' : 's'} ago`;
}
