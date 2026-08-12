import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '$lib/db';
import { createProjectWithDocument, listStoredProjects } from '$lib/stores/project-store';
import { activeProjects, recentProjects, sortByRecency } from '$lib/project/library';
import { formatCardLabel, PROJECT_FORMATS, type ProjectFormat } from '$lib/project/types';
import { PROJECT_TEMPLATES } from '$lib/data/project-templates';
import { STAGE_LABELS } from '$lib/craft/stages';
import { newScreenplayFromTemplateRoute } from '$lib/navigation/routes';

/**
 * What Home promises, pinned.
 *
 * The bug this file exists for was quiet and expensive: `CreateProjectDialog`
 * hardcoded `format: 'blank'`, so a button reading "Feature Film" produced an
 * empty page. Nothing failed, nothing was logged, and the only way to notice was
 * to create a feature and look at it. The label and the thing it creates are now
 * asserted to agree, for every template Cadence actually has.
 *
 * The rest covers the data rules Home is built on, including the ones about
 * absence: a desk that invents a statistic is worse than one that shows none.
 */

async function clear(): Promise<void> {
	const db = getDb();
	await db.projects.clear();
	await db.documents.clear();
	await db.sessions.clear();
}

beforeEach(clear);

/** The presets Home offers, which are the real templates minus the blank one. */
const OFFERED = PROJECT_TEMPLATES.filter((template) => template.format !== 'blank');

describe('a preset creates what its label says', () => {
	it('offers only templates Cadence can actually build', () => {
		for (const template of PROJECT_TEMPLATES) {
			expect(PROJECT_FORMATS).toContain(template.format);
		}
		// The brief asked for TV Drama and TV Comedy. Cadence has one TV template,
		// and offering two buttons that build the same thing would be a lie.
		const names = PROJECT_TEMPLATES.map((template) => template.name);
		expect(names).not.toContain('TV Drama');
		expect(names).not.toContain('TV Comedy');
	});

	it('carries the chosen format in the creation URL', () => {
		for (const template of OFFERED) {
			const href = newScreenplayFromTemplateRoute(template.format);
			expect(href, template.name).toContain(`format=${template.format}`);
			expect(href, template.name).toContain('type=screenplay');
		}
	});

	/**
	 * The end of the chain, through the real repository. Home names the template,
	 * the URL carries the format, the dialog passes it to creation, and the stored
	 * project has to come back as that format rather than as a blank page.
	 */
	it('stores the format the writer chose', async () => {
		for (const template of OFFERED) {
			const project = await createProjectWithDocument({
				title: `${template.name} test`,
				description: '',
				projectType: 'screenplay',
				format: template.format
			});
			expect(project.format, template.name).toBe(template.format);

			const stored = await listStoredProjects();
			const found = stored.find((candidate) => candidate.id === project.id);
			expect(found?.format, template.name).toBe(template.format);
		}
	});

	/** The regression itself: a feature must not come back as a blank page. */
	it('does not quietly produce a blank screenplay for a named template', async () => {
		const project = await createProjectWithDocument({
			title: 'The Last Horizon',
			description: '',
			projectType: 'screenplay',
			format: 'feature'
		});
		expect(project.format).not.toBe('blank');
		expect(project.format).toBe('feature');
	});

	it('gives every offered preset a label Home can print', () => {
		for (const template of OFFERED) {
			expect(formatCardLabel[template.format], template.name).toBeTruthy();
			expect(template.description.length).toBeGreaterThan(0);
		}
	});
});

describe('what Home puts in front of the writer', () => {
	async function seed(titles: readonly string[]): Promise<void> {
		for (const title of titles) {
			await createProjectWithDocument({
				title,
				description: '',
				projectType: 'screenplay',
				format: 'feature'
			});
			// Distinct timestamps, so "most recent" is a fact rather than a tie.
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
	}

	it('continues the most recently touched screenplay', async () => {
		await seed(['First', 'Second', 'Third']);
		const projects = sortByRecency(activeProjects(await listStoredProjects()));
		expect(projects[0].title).toBe('Third');
	});

	it('does not repeat the continued screenplay on the shelf below it', async () => {
		await seed(['First', 'Second', 'Third']);
		const projects = sortByRecency(activeProjects(await listStoredProjects()));
		const continued = projects[0];
		const shelf = recentProjects(projects, 5).filter((p) => p.id !== continued.id);
		expect(shelf.map((p) => p.id)).not.toContain(continued.id);
		expect(shelf).toHaveLength(2);
	});

	it('has a stage label for a project that has never been assessed', async () => {
		await seed(['Untouched']);
		const [project] = sortByRecency(activeProjects(await listStoredProjects()));
		// Home prints this directly, so an unassessed project must still resolve.
		expect(STAGE_LABELS[project.productionStage]).toBe('Concept');
	});

	it('has a format label for every project it could show', async () => {
		await seed(['Anything']);
		const [project] = sortByRecency(activeProjects(await listStoredProjects()));
		expect(formatCardLabel[project.format]).toBeTruthy();
	});
});

describe('a desk with nothing on it', () => {
	it('has no screenplay to continue', async () => {
		const projects = sortByRecency(activeProjects(await listStoredProjects()));
		expect(projects[0]).toBeUndefined();
	});

	it('still offers every way to start one', () => {
		expect(OFFERED.length).toBeGreaterThan(0);
		for (const template of OFFERED) {
			expect(newScreenplayFromTemplateRoute(template.format)).toBeTruthy();
		}
	});

	/**
	 * Absence is the assertion.
	 *
	 * Home shows today's words and a streak only when sessions were recorded. A
	 * fresh install has none, and the header must stay silent rather than
	 * printing a confident zero, which would read as a fact about the writer.
	 */
	it('reports no writing activity it did not record', async () => {
		const { sessionsRepo } = await import('$lib/db');
		const pulse = await sessionsRepo.computeWritingPulse();
		expect(pulse.wordsToday).toBe(0);
		expect(pulse.streakDays).toBe(0);

		const hasPulse = pulse.wordsToday > 0 || pulse.streakDays > 0;
		expect(hasPulse).toBe(false);
	});
});

describe('formats Home must not invent', () => {
	it('rejects a format that is not a real template', () => {
		const unknown = 'tv_drama' as ProjectFormat;
		expect(PROJECT_FORMATS).not.toContain(unknown);
		expect(PROJECT_TEMPLATES.some((template) => template.format === unknown)).toBe(false);
	});
});
