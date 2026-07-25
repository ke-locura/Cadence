import { z } from 'zod';

/** Cadence is a screenplay-only product: every format here is a screenplay sub-type. */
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
	format: z.enum(PROJECT_FORMATS),
	writingMode: z.enum(WRITING_MODES).default('bound'),
	status: z.enum(PROJECT_STATUSES).optional()
});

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
	format: z.enum(PROJECT_FORMATS),
	status: z.enum(PROJECT_STATUSES),
	writingMode: z.enum(WRITING_MODES).default('bound'),
	createdAt: isoDatetime,
	updatedAt: isoDatetime,
	lastOpenedAt: isoDatetime.nullable(),
	documentId: z.string().min(1),
	pageCount: z.number().int().nonnegative(),
	estimatedRuntimeMinutes: z.number().nonnegative()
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
