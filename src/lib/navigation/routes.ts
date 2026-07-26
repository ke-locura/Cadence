import { PROJECT_TYPE_META, type ProjectType } from '$lib/project/types';

/**
 * Every Cadence URL is built here. Components import these helpers rather than
 * assembling paths by hand, so the canonical shape changes in one place and a
 * project id can never reach a URL unencoded.
 */

export function homeRoute(): string {
	return '/';
}

export function projectsRoute(): string {
	return '/projects';
}

export function newProjectRoute(type?: ProjectType): string {
	return type ? `/projects/new?type=${type}` : '/projects/new';
}

export function importRoute(): string {
	return '/import';
}

/** Project ids come from storage and from the URL, so they are always encoded. */
function projectSegment(projectId: string): string {
	return `/project/${encodeURIComponent(projectId)}`;
}

export function projectOverviewRoute(projectId: string): string {
	return projectSegment(projectId);
}

export function screenplayRoute(projectId: string): string {
	return `${projectSegment(projectId)}/screenplay`;
}

export function novelRoute(projectId: string): string {
	return `${projectSegment(projectId)}/novel`;
}

export function storybookRoute(projectId: string): string {
	return `${projectSegment(projectId)}/storybook`;
}

export function projectSettingsRoute(projectId: string): string {
	return `${projectSegment(projectId)}/settings`;
}

/** The workspace a project opens into, decided only by its canonical type. */
export function workspaceRoute(projectId: string, type: ProjectType): string {
	return `${projectSegment(projectId)}/${PROJECT_TYPE_META[type].workspaceSegment}`;
}

export const GLOBAL_NAV_IDS = ['home', 'projects', 'new', 'import'] as const;
export type GlobalNavId = (typeof GLOBAL_NAV_IDS)[number];

export interface GlobalNavItem {
	id: GlobalNavId;
	label: string;
	path: string;
}

export const GLOBAL_NAV: GlobalNavItem[] = [
	{ id: 'home', label: 'Home', path: homeRoute() },
	{ id: 'projects', label: 'Projects', path: projectsRoute() },
	{ id: 'new', label: 'New Project', path: '/projects/new' },
	{ id: 'import', label: 'Import', path: importRoute() }
];

/**
 * Which global destination a pathname belongs to.
 *
 * Matching is segment-aware rather than substring-based: `/projects/new` is its
 * own destination and must not also light up Projects, and `/project/abc` is a
 * project workspace that belongs to none of the global items.
 */
export function activeGlobalNav(pathname: string): GlobalNavId | null {
	const path = pathname.replace(/\/+$/, '') || '/';
	if (path === '/') return 'home';
	if (path === '/import' || path.startsWith('/import/')) return 'import';
	if (path === '/projects/new') return 'new';
	if (path === '/projects' || path.startsWith('/projects/')) return 'projects';
	return null;
}
