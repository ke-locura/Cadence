import { resolve } from '$app/paths';
import type { ResolvedPathname } from '$app/types';
import type { IconName } from '$lib/components/ui/Icon.svelte';

/**
 * Every Cadence URL is built here. Components import these helpers rather than
 * assembling paths by hand, so the canonical shape changes in one place and a
 * project id can never reach a URL unencoded.
 *
 * Every helper is backed by `resolve()` against a real SvelteKit route id, which
 * makes the registry refuse to name a destination that does not exist: writing
 * the helper before its route stops the build. Helpers are therefore added in
 * the same commit as the route they point at, never ahead of it. That invariant
 * is what keeps navigation free of dead ends.
 */

export function homeRoute(): ResolvedPathname {
	return resolve('/');
}

export function projectsRoute(): ResolvedPathname {
	return resolve('/projects');
}

/** The only creation route exposed while the screenplay workspace is complete. */
export function newScreenplayRoute(): ResolvedPathname {
	return resolve('/projects/new?type=screenplay');
}

/**
 * Creation, starting from a named template.
 *
 * Home offers the templates by name, and the choice travels in the URL so that
 * "Feature Film" actually opens a feature. Built here rather than at the call
 * site for the reason every helper in this file exists: a path assembled by
 * hand is a path that can go somewhere that does not exist.
 */
export function newScreenplayFromTemplateRoute(format: string): ResolvedPathname {
	return `${resolve('/projects/new')}?type=screenplay&format=${encodeURIComponent(
		format
	)}` as ResolvedPathname;
}

/**
 * `resolve()` substitutes route parameters verbatim, so an id containing `/`,
 * `?` or a space would escape its segment. Ids reach Cadence from local storage
 * and from imported `.cadence` manifests, neither of which is trusted to be
 * path-safe, so every id is encoded here before it becomes part of a URL.
 */
function pathSafe(projectId: string): string {
	return encodeURIComponent(projectId);
}

/** Where a library card opens to. */
export function projectOpenRoute(projectId: string): ResolvedPathname {
	return resolve('/projects/[projectId]', { projectId: pathSafe(projectId) });
}

/** A director's body of work. Reachable from anywhere, like the library. */
export function filmographyRoute(): ResolvedPathname {
	return resolve('/filmography');
}

/** A project's production journey: its stage, its craft log, its observations. */
export function projectJourneyRoute(projectId: string): ResolvedPathname {
	return resolve('/projects/[projectId]/journey', { projectId: pathSafe(projectId) });
}

/** Where the writer develops the story around the screenplay. */
export function projectDeskRoute(projectId: string): ResolvedPathname {
	return resolve('/projects/[projectId]/desk', { projectId: pathSafe(projectId) });
}

export const GLOBAL_NAV_IDS = ['home', 'projects', 'new', 'import', 'filmography'] as const;
export type GlobalNavId = (typeof GLOBAL_NAV_IDS)[number];

export interface GlobalNavItem {
	id: GlobalNavId;
	label: string;
	path: ResolvedPathname;
	icon: IconName;
}

/**
 * The global destinations that exist and work. Items are added as their routes
 * land, so the sidebar can never render a control that goes nowhere.
 */
export function globalNav(): GlobalNavItem[] {
	return [
		{ id: 'home', label: 'Home', path: homeRoute(), icon: 'home' },
		{ id: 'projects', label: 'Projects', path: projectsRoute(), icon: 'projects' },
		{ id: 'filmography', label: 'Filmography', path: filmographyRoute(), icon: 'film' }
	];
}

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
	if (path === '/filmography' || path.startsWith('/filmography/')) return 'filmography';
	if (path === '/projects/new') return 'new';
	if (path === '/projects' || path.startsWith('/projects/')) return 'projects';
	return null;
}
