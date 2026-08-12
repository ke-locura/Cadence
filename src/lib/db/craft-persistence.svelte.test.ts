import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from './cadence-db';
import { filmographyRepo, projectsRepo } from './index';
import { projectSchema, type Project } from '$lib/project/types';

/**
 * The craft persistence layer against real IndexedDB.
 *
 * These run in the browser project precisely so the storage is genuine: the
 * `$state.snapshot` unwrap in `CraftState.snapshotPatch` exists because the
 * structured clone algorithm refuses a Proxy, and that failure only reproduces
 * against an actual object store.
 */

function makeProject(id: string): Project {
	return projectSchema.parse({
		id,
		title: 'Ashes of Tomorrow',
		format: 'feature',
		status: 'draft',
		writingMode: 'bound',
		createdAt: '2026-07-18T09:40:00.000Z',
		updatedAt: '2026-07-18T09:40:00.000Z',
		lastOpenedAt: null,
		documentId: `doc-${id}`,
		pageCount: 118,
		estimatedRuntimeMinutes: 118
	});
}

beforeEach(async () => {
	const db = getDb();
	await db.projects.clear();
	await db.filmography.clear();
});

describe('saveCraftState', () => {
	it('round-trips the journey through the store', async () => {
		await projectsRepo.saveProject(makeProject('p1'));
		await projectsRepo.saveCraftState('p1', {
			productionStage: 'first-draft',
			stageHistory: [
				{ stage: 'first-draft', reachedAt: '2026-08-01T10:00:00.000Z', confirmed: false }
			],
			craftLog: [
				{
					milestoneKey: 'first-draft',
					milestoneClass: 'major',
					occurredAt: '2026-08-01T10:00:00.000Z'
				}
			],
			draftBaseline: null,
			isLocked: false,
			isCompleted: false
		});

		const stored = await projectsRepo.getProject('p1');
		expect(stored?.productionStage).toBe('first-draft');
		expect(stored?.stageHistory).toHaveLength(1);
		expect(stored?.craftLog[0].milestoneKey).toBe('first-draft');
	});

	/**
	 * Reaching a stage is something the screenplay did, not an edit the writer
	 * made. Promoting the project up the "last edited" order because Cadence
	 * noticed something would be the software taking credit for the work.
	 */
	it('leaves updatedAt alone', async () => {
		const project = makeProject('p2');
		await projectsRepo.saveProject(project);
		await projectsRepo.saveCraftState('p2', {
			productionStage: 'outline',
			stageHistory: [],
			craftLog: [],
			draftBaseline: null,
			isLocked: false,
			isCompleted: false
		});
		expect((await projectsRepo.getProject('p2'))?.updatedAt).toBe(project.updatedAt);
	});

	it('stores a draft baseline when one has been captured', async () => {
		await projectsRepo.saveProject(makeProject('p3'));
		await projectsRepo.saveCraftState('p3', {
			productionStage: 'first-draft',
			stageHistory: [],
			craftLog: [],
			draftBaseline: {
				sceneCount: 48,
				pageCount: 102,
				dialogueRatio: 0.42,
				capturedAt: '2026-08-01T10:00:00.000Z'
			},
			isLocked: false,
			isCompleted: false
		});
		expect((await projectsRepo.getProject('p3'))?.draftBaseline?.pageCount).toBe(102);
	});
});

describe('startProjectSession', () => {
	it('counts openings and returns the new count', async () => {
		await projectsRepo.saveProject(makeProject('p4'));
		expect(await projectsRepo.startProjectSession('p4')).toBe(1);
		expect(await projectsRepo.startProjectSession('p4')).toBe(2);
		expect((await projectsRepo.getProject('p4'))?.sessionCount).toBe(2);
	});

	it('records the opening time', async () => {
		await projectsRepo.saveProject(makeProject('p5'));
		await projectsRepo.startProjectSession('p5');
		expect((await projectsRepo.getProject('p5'))?.lastOpenedAt).not.toBeNull();
	});

	it('returns zero for a project that is not there', async () => {
		expect(await projectsRepo.startProjectSession('missing')).toBe(0);
	});
});

describe('the filmography shelf', () => {
	it('shelves a completed project', async () => {
		const id = await filmographyRepo.upsertProjectEntry({
			projectId: 'p6',
			title: 'Ashes of Tomorrow',
			genre: 'Drama',
			kind: 'feature',
			runtime: 112,
			pages: 118,
			completedAt: '2026-08-01T10:00:00.000Z',
			year: null,
			stage: 'completed',
			revisionCount: 3,
			writingDuration: 4200,
			status: 'Completed',
			sortOrder: 0
		});

		const entries = await filmographyRepo.listFilmography();
		expect(entries).toHaveLength(1);
		expect(entries[0].id).toBe(id);
		expect(entries[0].isManual).toBe(false);
	});

	/**
	 * Idempotent by project id, so re-completing a screenplay that was reopened
	 * and finished again updates its entry instead of shelving the same title
	 * twice.
	 */
	it('replaces the entry when a project is completed again', async () => {
		const entry = {
			projectId: 'p7',
			title: 'Ashes of Tomorrow',
			genre: null,
			kind: 'feature' as const,
			runtime: 112,
			pages: 118,
			completedAt: '2026-08-01T10:00:00.000Z',
			year: null,
			stage: 'completed' as const,
			revisionCount: 3,
			writingDuration: null,
			status: 'Completed',
			sortOrder: 0
		};
		const first = await filmographyRepo.upsertProjectEntry(entry);
		const second = await filmographyRepo.upsertProjectEntry({ ...entry, pages: 121 });

		expect(second).toBe(first);
		const entries = await filmographyRepo.listFilmography();
		expect(entries).toHaveLength(1);
		expect(entries[0].pages).toBe(121);
	});

	/** A writer's filmography did not begin when they installed Cadence. */
	it('shelves work written elsewhere', async () => {
		await filmographyRepo.addManualEntry({ title: 'Riverbed', year: 2019, kind: 'short' });
		const entries = await filmographyRepo.listFilmography();
		expect(entries[0].isManual).toBe(true);
		expect(entries[0].projectId).toBeNull();
	});

	it('reads backwards from the most recent work', async () => {
		await filmographyRepo.addManualEntry({ title: 'Older', year: 2015, kind: 'short' });
		await filmographyRepo.addManualEntry({ title: 'Newer', year: 2021, kind: 'feature' });
		expect((await filmographyRepo.listFilmography()).map((e) => e.title)).toEqual([
			'Newer',
			'Older'
		]);
	});

	it('finds the entry belonging to a project', async () => {
		await filmographyRepo.addManualEntry({ title: 'Riverbed', year: 2019, kind: 'short' });
		expect(await filmographyRepo.findEntryForProject('p8')).toBeUndefined();
	});

	/**
	 * A filmography is a record of work that outlives the project file, so
	 * deleting the project must not unwrite the fact that it was finished.
	 */
	it('survives the deletion of the project it came from', async () => {
		await projectsRepo.saveProject(makeProject('p9'));
		await filmographyRepo.upsertProjectEntry({
			projectId: 'p9',
			title: 'Ashes of Tomorrow',
			genre: null,
			kind: 'feature',
			runtime: 112,
			pages: 118,
			completedAt: '2026-08-01T10:00:00.000Z',
			year: null,
			stage: 'completed',
			revisionCount: null,
			writingDuration: null,
			status: 'Completed',
			sortOrder: 0
		});

		await projectsRepo.deleteProject('p9');

		expect(await projectsRepo.getProject('p9')).toBeUndefined();
		expect(await filmographyRepo.listFilmography()).toHaveLength(1);
	});
});

describe('setProjectFilmographyEntry and setInsightsEnabled', () => {
	it('links a project to its shelved entry', async () => {
		await projectsRepo.saveProject(makeProject('p10'));
		await projectsRepo.setProjectFilmographyEntry('p10', 7);
		expect((await projectsRepo.getProject('p10'))?.filmographyEntryId).toBe(7);
	});

	/** Observations about how someone writes are opted into, never switched on. */
	it('keeps insights off until they are asked for', async () => {
		await projectsRepo.saveProject(makeProject('p11'));
		expect((await projectsRepo.getProject('p11'))?.enableInsights).toBe(false);
		await projectsRepo.setInsightsEnabled('p11', true);
		expect((await projectsRepo.getProject('p11'))?.enableInsights).toBe(true);
	});
});
