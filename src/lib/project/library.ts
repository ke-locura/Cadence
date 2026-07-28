import {
	PROJECT_STATUSES,
	PROJECT_TITLE_MAX_LENGTH,
	PROJECT_TYPE_META,
	formatCardLabel,
	relativeTime,
	runtimeLabel,
	type Project,
	type ProjectStatus
} from './types';

/**
 * The pure shaping rules behind the projects library: ordering, search, and the
 * few lines of metadata a card shows. Kept away from both Dexie and the DOM so
 * the rules can be tested directly and reused by Home's recent list.
 */

export const RECENT_PROJECT_LIMIT = 3;

/** Shown wherever a writer is asked for a title, so the limit is never a surprise. */
export const PROJECT_TITLE_MAX_LENGTH_HINT = `Up to ${PROJECT_TITLE_MAX_LENGTH} characters.`;

/** Most recently edited first. Unparseable timestamps sort last rather than throwing. */
export function sortByRecency(projects: readonly Project[]): Project[] {
	return [...projects].sort((a, b) => editedAt(b) - editedAt(a));
}

function editedAt(project: Project): number {
	const parsed = Date.parse(project.updatedAt);
	return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/* Sorting and filtering */

export const PROJECT_SORTS = ['recent', 'title', 'longest'] as const;
export type ProjectSort = (typeof PROJECT_SORTS)[number];

export const PROJECT_SORT_LABELS: Record<ProjectSort, string> = {
	recent: 'Last edited',
	title: 'Title',
	longest: 'Longest'
};

/** `all` is not a status; it is the absence of a status filter. */
export type ProjectFilter = 'all' | ProjectStatus;

export const PROJECT_FILTERS: readonly ProjectFilter[] = ['all', ...PROJECT_STATUSES];

export const PROJECT_FILTER_LABELS: Record<ProjectFilter, string> = {
	all: 'All',
	draft: 'Draft',
	'in-revision': 'In revision',
	complete: 'Complete'
};

/**
 * Order the library. Title sort is locale-aware and numeric so "Scene 2" comes
 * before "Scene 10", which a plain code-point comparison gets backwards.
 */
export function sortProjects(projects: readonly Project[], sort: ProjectSort): Project[] {
	switch (sort) {
		case 'title':
			return [...projects].sort((a, b) =>
				a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
			);
		case 'longest':
			return [...projects].sort((a, b) => b.pageCount - a.pageCount || editedAt(b) - editedAt(a));
		case 'recent':
		default:
			return sortByRecency(projects);
	}
}

export function filterProjects(projects: readonly Project[], filter: ProjectFilter): Project[] {
	return filter === 'all' ? [...projects] : projects.filter((project) => project.status === filter);
}

/** How many projects each filter would show, for the counts on the filter chips. */
export function filterCounts(projects: readonly Project[]): Record<ProjectFilter, number> {
	const counts = { all: projects.length } as Record<ProjectFilter, number>;
	for (const status of PROJECT_STATUSES) {
		counts[status] = projects.filter((project) => project.status === status).length;
	}
	return counts;
}

/**
 * Title search. Normalised so that case and accents do not hide a match: a
 * writer who typed "Étude" should still find it after typing "etude".
 */
export function searchProjects(projects: readonly Project[], query: string): Project[] {
	const needle = normalise(query);
	if (!needle) return [...projects];
	return projects.filter((project) => normalise(project.title).includes(needle));
}

function normalise(value: string): string {
	return value
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.trim()
		.toLowerCase();
}

/** The head of the recency order, which is what "Recent" means here. */
export function recentProjects(
	projects: readonly Project[],
	limit = RECENT_PROJECT_LIMIT
): Project[] {
	return sortByRecency(projects).slice(0, Math.max(0, limit));
}

/** The writing type badge on a card. Reads the canonical discriminator, never the format. */
export function projectTypeLabel(project: Pick<Project, 'projectType'>): string {
	return PROJECT_TYPE_META[project.projectType].label;
}

/**
 * What a card says about the shape of the work. Screenplays are measured in
 * pages and running time; a novel is not, so it is not given a screenplay
 * measurement it has no basis for.
 */
export function projectProgressLabel(project: Project): string {
	if (project.projectType === 'screenplay') {
		const pages = `${project.pageCount} ${project.pageCount === 1 ? 'page' : 'pages'}`;
		return `${pages} · ${runtimeLabel(project.estimatedRuntimeMinutes)}`;
	}
	return 'Manuscript';
}

/** The sub-heading under a card title: what this project is. */
export function projectFormatLabel(project: Project): string {
	return project.projectType === 'screenplay'
		? formatCardLabel[project.format]
		: PROJECT_TYPE_META[project.projectType].label;
}

/** When the project was last edited, in words. */
export function projectEditedLabel(project: Project, now = Date.now()): string {
	return relativeTime(project.updatedAt, now);
}
