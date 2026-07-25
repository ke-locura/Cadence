import type { ProjectFormat, ProjectStatus } from '$lib/project/types';

/**
 * A sample project before it has been seeded into local storage. It is not a
 * `Project`: no document exists yet, so there is no `documentId`, and the
 * creation timestamps are assigned at seed time.
 */
export interface SampleProjectSeed {
	id: string;
	title: string;
	format: ProjectFormat;
	status: ProjectStatus;
	pageCount: number;
	estimatedRuntimeMinutes: number;
	/** Seeds both `createdAt` and `updatedAt` so samples sort deterministically. */
	updatedAt: string;
}

/**
 * Demonstration projects seeded on first visit to their URL, so an empty
 * install has something to open. These ids are navigated to directly by the
 * Playwright suites, so removing or renaming one breaks end-to-end coverage.
 */
export const sampleProjects: SampleProjectSeed[] = [
	{
		id: 'ashes-of-tomorrow',
		title: 'Ashes of Tomorrow',
		format: 'feature',
		status: 'in-revision',
		pageCount: 118,
		estimatedRuntimeMinutes: 118,
		updatedAt: '2026-07-18T09:40:00Z'
	},
	{
		id: 'the-last-broadcast',
		title: 'The Last Broadcast',
		format: 'tv_episode',
		status: 'draft',
		pageCount: 54,
		estimatedRuntimeMinutes: 52,
		updatedAt: '2026-07-17T14:12:00Z'
	},
	{
		id: 'glass-kingdom',
		title: 'Glass Kingdom',
		format: 'tv_episode',
		status: 'complete',
		pageCount: 61,
		estimatedRuntimeMinutes: 58,
		updatedAt: '2026-07-14T18:03:00Z'
	},
	{
		id: 'untitled-thriller',
		title: 'Untitled Thriller',
		format: 'short_film',
		status: 'draft',
		pageCount: 12,
		estimatedRuntimeMinutes: 11,
		updatedAt: '2026-07-11T08:20:00Z'
	}
];
