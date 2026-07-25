export type ProjectStatus = 'draft' | 'in-revision' | 'complete';

export type ProjectFormat = 'Screenplay' | 'Feature' | 'Short Film' | 'TV Pilot' | 'Limited Series';

export type StatusBadgeVariant = 'neutral' | 'purple' | 'success' | 'warning' | 'danger';

export interface Project {
	id: string;
	title: string;
	format: ProjectFormat;
	status: ProjectStatus;
	pageCount: number;
	/** Human-readable estimate, e.g. "112 min". */
	estimatedRuntime: string;
	/** Relative label for display, e.g. "2 hours ago". */
	lastEdited: string;
	/** ISO-8601 timestamp used for sorting. */
	updatedAt: string;
}

export const statusMeta: Record<ProjectStatus, { label: string; badge: StatusBadgeVariant }> = {
	draft: { label: 'Draft', badge: 'neutral' },
	'in-revision': { label: 'In revision', badge: 'warning' },
	complete: { label: 'Complete', badge: 'success' }
};

export const projects: Project[] = [
	{
		id: 'ashes-of-tomorrow',
		title: 'Ashes of Tomorrow',
		format: 'Feature',
		status: 'in-revision',
		pageCount: 118,
		estimatedRuntime: '118 min',
		lastEdited: '2 hours ago',
		updatedAt: '2026-07-18T09:40:00Z'
	},
	{
		id: 'the-last-broadcast',
		title: 'The Last Broadcast',
		format: 'Limited Series',
		status: 'draft',
		pageCount: 54,
		estimatedRuntime: '52 min',
		lastEdited: 'Yesterday',
		updatedAt: '2026-07-17T14:12:00Z'
	},
	{
		id: 'glass-kingdom',
		title: 'Glass Kingdom',
		format: 'TV Pilot',
		status: 'complete',
		pageCount: 61,
		estimatedRuntime: '58 min',
		lastEdited: '4 days ago',
		updatedAt: '2026-07-14T18:03:00Z'
	},
	{
		id: 'untitled-thriller',
		title: 'Untitled Thriller',
		format: 'Short Film',
		status: 'draft',
		pageCount: 12,
		estimatedRuntime: '11 min',
		lastEdited: 'Last week',
		updatedAt: '2026-07-11T08:20:00Z'
	}
];

export function getRecentProjects(source: Project[] = projects, limit = 3): Project[] {
	return [...source]
		.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
		.slice(0, limit);
}

export function getMostRecentlyEdited(source: Project[] = projects): Project | undefined {
	return getRecentProjects(source, 1)[0];
}
