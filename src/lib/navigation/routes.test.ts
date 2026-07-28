import { describe, expect, it } from 'vitest';
import {
	activeGlobalNav,
	globalNav,
	homeRoute,
	newScreenplayRoute,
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
});

describe('globalNav', () => {
	it('lists only destinations that resolve to a real route', () => {
		expect(globalNav().map((item) => item.id)).toEqual(['home', 'projects']);
	});

	it('gives every item a path and its semantic icon', () => {
		expect(globalNav().map(({ id, icon }) => [id, icon])).toEqual([
			['home', 'home'],
			['projects', 'projects']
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
