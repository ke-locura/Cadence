import { describe, expect, it } from 'vitest';
import {
	activeGlobalNav,
	homeRoute,
	importRoute,
	newProjectRoute,
	novelRoute,
	projectOverviewRoute,
	projectSettingsRoute,
	projectsRoute,
	screenplayRoute,
	storybookRoute,
	workspaceRoute
} from './routes';

describe('route helpers', () => {
	it('builds the global destinations', () => {
		expect(homeRoute()).toBe('/');
		expect(projectsRoute()).toBe('/projects');
		expect(importRoute()).toBe('/import');
		expect(newProjectRoute()).toBe('/projects/new');
	});

	it('carries a preselected writing type into the new project flow', () => {
		expect(newProjectRoute('screenplay')).toBe('/projects/new?type=screenplay');
		expect(newProjectRoute('novel')).toBe('/projects/new?type=novel');
		expect(newProjectRoute('storybook')).toBe('/projects/new?type=storybook');
	});

	it('uses the singular project namespace', () => {
		expect(projectOverviewRoute('abc123')).toBe('/project/abc123');
		expect(screenplayRoute('abc123')).toBe('/project/abc123/screenplay');
		expect(novelRoute('abc123')).toBe('/project/abc123/novel');
		expect(storybookRoute('abc123')).toBe('/project/abc123/storybook');
		expect(projectSettingsRoute('abc123')).toBe('/project/abc123/settings');
	});

	it('derives the workspace route from the project type', () => {
		expect(workspaceRoute('abc', 'screenplay')).toBe('/project/abc/screenplay');
		expect(workspaceRoute('abc', 'novel')).toBe('/project/abc/novel');
		expect(workspaceRoute('abc', 'storybook')).toBe('/project/abc/storybook');
	});

	it('encodes ids so an unusual id cannot break out of its segment', () => {
		expect(projectOverviewRoute('a/b')).toBe('/project/a%2Fb');
		expect(novelRoute('a b')).toBe('/project/a%20b/novel');
		expect(projectOverviewRoute('a?b=1')).toBe('/project/a%3Fb%3D1');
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
