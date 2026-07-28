import { describe, expect, it } from 'vitest';
import {
	PROJECT_FILTERS,
	PROJECT_FILTER_LABELS,
	PROJECT_SORTS,
	PROJECT_SORT_LABELS,
	RECENT_PROJECT_LIMIT,
	filterCounts,
	filterProjects,
	sortProjects,
	projectEditedLabel,
	projectFormatLabel,
	projectProgressLabel,
	projectTypeLabel,
	recentProjects,
	searchProjects,
	sortByRecency
} from './library';
import { projectSchema, type Project, type ProjectType } from './types';

function project(overrides: Partial<Project> & { id: string }): Project {
	return projectSchema.parse({
		title: `Project ${overrides.id}`,
		projectType: 'screenplay',
		format: 'blank',
		status: 'draft',
		writingMode: 'bound',
		createdAt: '2026-01-01T00:00:00.000Z',
		updatedAt: '2026-01-01T00:00:00.000Z',
		lastOpenedAt: null,
		documentId: `document-${overrides.id}`,
		pageCount: 0,
		estimatedRuntimeMinutes: 0,
		...overrides
	});
}

const older = project({ id: 'older', title: 'Ashes', updatedAt: '2026-01-01T00:00:00.000Z' });
const newer = project({ id: 'newer', title: 'Beacon', updatedAt: '2026-06-01T00:00:00.000Z' });
const newest = project({ id: 'newest', title: 'Cinders', updatedAt: '2026-07-01T00:00:00.000Z' });

describe('sortByRecency', () => {
	it('puts the most recently edited project first', () => {
		expect(sortByRecency([older, newest, newer]).map((p) => p.id)).toEqual([
			'newest',
			'newer',
			'older'
		]);
	});

	it('does not mutate the input', () => {
		const input = [older, newest];
		sortByRecency(input);
		expect(input.map((p) => p.id)).toEqual(['older', 'newest']);
	});

	/** A row with an unreadable timestamp still belongs in the library, just last. */
	it('sorts an unparseable timestamp last rather than throwing', () => {
		const broken = { ...older, id: 'broken', updatedAt: 'not-a-date' } as Project;
		expect(sortByRecency([broken, newer]).map((p) => p.id)).toEqual(['newer', 'broken']);
	});
});

describe('searchProjects', () => {
	const library = [older, newer, newest];

	it('returns everything for an empty query', () => {
		expect(searchProjects(library, '')).toHaveLength(3);
		expect(searchProjects(library, '   ')).toHaveLength(3);
	});

	it('matches part of a title, ignoring case', () => {
		expect(searchProjects(library, 'BEAC').map((p) => p.id)).toEqual(['newer']);
	});

	it('ignores accents so a plain keyboard still finds the title', () => {
		const accented = project({ id: 'accented', title: 'Étude in Grey' });
		expect(searchProjects([accented], 'etude').map((p) => p.id)).toEqual(['accented']);
		expect(searchProjects([accented], 'Étude').map((p) => p.id)).toEqual(['accented']);
	});

	it('returns nothing when no title matches', () => {
		expect(searchProjects(library, 'nothing here')).toEqual([]);
	});

	it('preserves the order it was given', () => {
		expect(searchProjects(sortByRecency(library), 'e').map((p) => p.id)).toEqual([
			'newest',
			'newer',
			'older'
		]);
	});
});

describe('recentProjects', () => {
	it('takes the head of the recency order', () => {
		expect(recentProjects([older, newest, newer]).map((p) => p.id)).toEqual([
			'newest',
			'newer',
			'older'
		]);
	});

	it('caps the list', () => {
		const many = Array.from({ length: 10 }, (_, index) =>
			project({ id: `p${index}`, updatedAt: `2026-01-0${(index % 9) + 1}T00:00:00.000Z` })
		);
		expect(recentProjects(many)).toHaveLength(RECENT_PROJECT_LIMIT);
	});

	it('is empty for an empty library', () => {
		expect(recentProjects([])).toEqual([]);
	});
});

describe('card labels', () => {
	it('badges the writing type from the canonical discriminator', () => {
		const cases: [ProjectType, string][] = [
			['screenplay', 'Screenplay'],
			['novel', 'Novel']
		];
		for (const [projectType, label] of cases) {
			expect(projectTypeLabel({ projectType })).toBe(label);
		}
	});

	/**
	 * A novel's format field is a screenplay subtype it never chose, so the badge
	 * must not read it. This is the bug the discriminator exists to prevent.
	 */
	it('does not describe a novel by its screenplay format', () => {
		const novel = project({ id: 'novel', projectType: 'novel', format: 'feature' });
		expect(projectTypeLabel(novel)).toBe('Novel');
		expect(projectFormatLabel(novel)).toBe('Novel');
		expect(projectFormatLabel(novel)).not.toBe('Feature');
	});

	it('names a screenplay by what it now contains', () => {
		expect(projectFormatLabel(project({ id: 'f', format: 'feature' }))).toBe('Feature');
		expect(projectFormatLabel(project({ id: 'b', format: 'blank' }))).toBe('Screenplay');
	});

	it('measures a screenplay in pages and running time', () => {
		const feature = project({ id: 'x', pageCount: 118, estimatedRuntimeMinutes: 118 });
		expect(projectProgressLabel(feature)).toBe('118 pages · 118 min');
	});

	it('says "page" for a one page screenplay', () => {
		expect(projectProgressLabel(project({ id: 'x', pageCount: 1 }))).toMatch(/^1 page /);
	});

	it('does not give a novel a screenplay measurement', () => {
		const novel = project({ id: 'novel', projectType: 'novel', pageCount: 118 });
		expect(projectProgressLabel(novel)).not.toContain('page');
	});

	it('says when a project was last edited', () => {
		const now = Date.parse('2026-07-01T01:00:00.000Z');
		expect(projectEditedLabel(newest, now)).toBe('1 hour ago');
	});
});

describe('sortProjects', () => {
	const alpha = project({
		id: 'a',
		title: 'Zulu',
		pageCount: 12,
		updatedAt: '2026-03-01T00:00:00.000Z'
	});
	const beta = project({
		id: 'b',
		title: 'alpha',
		pageCount: 90,
		updatedAt: '2026-01-01T00:00:00.000Z'
	});
	const gamma = project({
		id: 'c',
		title: 'Scene 10',
		pageCount: 45,
		updatedAt: '2026-06-01T00:00:00.000Z'
	});
	const delta = project({
		id: 'd',
		title: 'Scene 2',
		pageCount: 45,
		updatedAt: '2026-05-01T00:00:00.000Z'
	});
	const library = [alpha, beta, gamma, delta];

	it('defaults to most recently edited', () => {
		expect(sortProjects(library, 'recent').map((p) => p.id)).toEqual(['c', 'd', 'a', 'b']);
	});

	it('sorts by title without letting case decide the order', () => {
		expect(sortProjects([alpha, beta], 'title').map((p) => p.id)).toEqual(['b', 'a']);
	});

	/** A plain code-point sort puts "Scene 10" before "Scene 2", which is wrong. */
	it('sorts numbered titles the way a person counts', () => {
		expect(sortProjects([gamma, delta], 'title').map((p) => p.title)).toEqual([
			'Scene 2',
			'Scene 10'
		]);
	});

	it('sorts by length, breaking ties on recency', () => {
		expect(sortProjects(library, 'longest').map((p) => p.id)).toEqual(['b', 'c', 'd', 'a']);
	});

	it('does not mutate the input', () => {
		const input = [alpha, beta];
		sortProjects(input, 'title');
		expect(input.map((p) => p.id)).toEqual(['a', 'b']);
	});
});

describe('filterProjects', () => {
	const draft = project({ id: 'd', status: 'draft' });
	const revising = project({ id: 'r', status: 'in-revision' });
	const done = project({ id: 'c', status: 'complete' });
	const library = [draft, revising, done];

	it('passes everything through for "all"', () => {
		expect(filterProjects(library, 'all')).toHaveLength(3);
	});

	it('keeps only the requested status', () => {
		expect(filterProjects(library, 'in-revision').map((p) => p.id)).toEqual(['r']);
		expect(filterProjects(library, 'complete').map((p) => p.id)).toEqual(['c']);
	});

	it('returns nothing when no project has that status', () => {
		expect(filterProjects([draft], 'complete')).toEqual([]);
	});

	it('counts every filter, including the ones that would be empty', () => {
		const counts = filterCounts(library);
		expect(counts).toEqual({ all: 3, draft: 1, 'in-revision': 1, complete: 1 });
		expect(filterCounts([])).toEqual({ all: 0, draft: 0, 'in-revision': 0, complete: 0 });
	});

	it('labels every filter and sort it can offer', () => {
		for (const filter of PROJECT_FILTERS) expect(PROJECT_FILTER_LABELS[filter]).toBeTruthy();
		for (const sort of PROJECT_SORTS) expect(PROJECT_SORT_LABELS[sort]).toBeTruthy();
	});
});
