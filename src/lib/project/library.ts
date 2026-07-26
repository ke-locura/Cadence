import {
	PROJECT_TITLE_MAX_LENGTH,
	PROJECT_TYPE_META,
	formatCardLabel,
	relativeTime,
	runtimeLabel,
	type Project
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
