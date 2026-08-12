import { describe, expect, it } from 'vitest';
import {
	activeGlobalNav,
	filmographyRoute,
	globalNav,
	homeRoute,
	newScreenplayRoute,
	projectJourneyRoute,
	projectOpenRoute,
	projectsRoute
} from './routes';

describe('route helpers', () => {
	it('builds the destinations that exist', () => {
		expect(homeRoute()).toBe('/');
		expect(projectsRoute()).toBe('/projects');
		expect(newScreenplayRoute()).toBe('/projects/new?type=screenplay');
	});

	it('opens a project by id', () => {
		expect(projectOpenRoute('abc123')).toBe('/projects/abc123');
	});

	it('encodes ids so an unusual id cannot break out of its segment', () => {
		expect(projectOpenRoute('a/b')).toBe('/projects/a%2Fb');
		expect(projectOpenRoute('a b')).toBe('/projects/a%20b');
		expect(projectOpenRoute('a?b=1')).toBe('/projects/a%3Fb%3D1');
	});

	it('reaches the filmography and a project journey', () => {
		expect(filmographyRoute()).toBe('/filmography');
		expect(projectJourneyRoute('abc123')).toBe('/projects/abc123/journey');
	});

	/** The journey helper encodes its id for the same reason the workspace does. */
	it('encodes a journey id too', () => {
		expect(projectJourneyRoute('a/b')).toBe('/projects/a%2Fb/journey');
	});
});

describe('globalNav', () => {
	it('lists only destinations that resolve to a real route', () => {
		expect(globalNav().map((item) => item.id)).toEqual(['home', 'projects', 'filmography']);
	});

	it('gives every item a path and its semantic icon', () => {
		expect(globalNav().map(({ id, icon }) => [id, icon])).toEqual([
			['home', 'home'],
			['projects', 'projects'],
			['filmography', 'film']
		]);
		for (const item of globalNav()) {
			expect(item.path).toBeTruthy();
			expect(item.label).toBeTruthy();
		}
	});
});

describe('activeGlobalNav', () => {
	it('marks each global destination', () => {
		expect(activeGlobalNav('/')).toBe('home');
		expect(activeGlobalNav('/projects')).toBe('projects');
		expect(activeGlobalNav('/projects/new')).toBe('new');
		expect(activeGlobalNav('/import')).toBe('import');
		expect(activeGlobalNav('/filmography')).toBe('filmography');
	});

	/**
	 * A project's journey lives under `/projects/`, so it belongs to Projects
	 * rather than lighting up Filmography, which is a separate destination.
	 */
	it('treats a project journey as part of Projects', () => {
		expect(activeGlobalNav('/projects/abc123/journey')).toBe('projects');
	});

	it('does not light up Projects while on Home', () => {
		expect(activeGlobalNav('/')).not.toBe('projects');
	});

	it('does not light up Projects while on New Project', () => {
		expect(activeGlobalNav('/projects/new')).toBe('new');
	});

	it('treats a project workspace as no global destination', () => {
		expect(activeGlobalNav('/project/abc123')).toBeNull();
		expect(activeGlobalNav('/project/abc123/novel')).toBeNull();
	});

	it('is not fooled by a substring match on "project"', () => {
		expect(activeGlobalNav('/project/projects')).toBeNull();
	});

	it('tolerates a trailing slash', () => {
		expect(activeGlobalNav('/projects/')).toBe('projects');
		expect(activeGlobalNav('/import/')).toBe('import');
	});
});
