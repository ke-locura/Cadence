import { describe, expect, it } from 'vitest';
import { projectSchema } from './types';
import { PRODUCTION_STAGES } from '$lib/craft/stages';

/**
 * A project row exactly as schema version 5 wrote it, before the production
 * journey existed. Every assertion here is about this row remaining readable.
 *
 * This is the failure the whole file exists to prevent: adding a field to a
 * stored schema without a default makes every previously saved project
 * unparseable, which is data loss dressed up as a validation error.
 */
const version5Row = {
	id: 'legacy-1',
	title: 'Ashes of Tomorrow',
	projectType: 'screenplay',
	description: '',
	format: 'feature',
	status: 'draft',
	writingMode: 'bound',
	createdAt: '2026-07-18T09:40:00.000Z',
	updatedAt: '2026-07-18T09:40:00.000Z',
	lastOpenedAt: null,
	documentId: 'doc-1',
	pageCount: 118,
	estimatedRuntimeMinutes: 118,
	pinnedAt: null,
	archivedAt: null,
	trashedAt: null
};

describe('craft fields on the project row', () => {
	it('parses a version 5 row that has none of them', () => {
		expect(() => projectSchema.parse(version5Row)).not.toThrow();
	});

	/**
	 * The defaults must equal the version 6 backfill value for value. If they
	 * ever disagree, a project reads as one thing before the migration runs and
	 * another after it, which would make the stage a project is at depend on
	 * whether Dexie had upgraded yet.
	 */
	it('defaults every field to the value the v6 migration backfills', () => {
		const parsed = projectSchema.parse(version5Row);
		expect(parsed.productionStage).toBe('concept');
		expect(parsed.stageHistory).toEqual([]);
		expect(parsed.craftLog).toEqual([]);
		expect(parsed.sessionCount).toBe(0);
		expect(parsed.draftBaseline).toBeNull();
		expect(parsed.isLocked).toBe(false);
		expect(parsed.isCompleted).toBe(false);
		expect(parsed.enableInsights).toBe(false);
		expect(parsed.filmographyEntryId).toBeNull();
	});

	/** An unassessed project is at the first stage, not at an "unset" value. */
	it('seeds an unassessed project at the first stage on the ladder', () => {
		expect(projectSchema.parse(version5Row).productionStage).toBe(PRODUCTION_STAGES[0]);
	});

	it('preserves a journey that has already been recorded', () => {
		const parsed = projectSchema.parse({
			...version5Row,
			productionStage: 'second-draft',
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
			sessionCount: 12,
			isCompleted: true,
			filmographyEntryId: 4
		});
		expect(parsed.productionStage).toBe('second-draft');
		expect(parsed.stageHistory[0].stage).toBe('first-draft');
		expect(parsed.craftLog[0].milestoneClass).toBe('major');
		expect(parsed.sessionCount).toBe(12);
		expect(parsed.isCompleted).toBe(true);
		expect(parsed.filmographyEntryId).toBe(4);
	});

	/**
	 * Quarantine rather than coerce, matching how `projectType` treats a value
	 * outside its union: a row Cadence cannot read is left in IndexedDB
	 * byte-for-byte instead of being rewritten to a stage its history does not
	 * support.
	 */
	it('rejects a stage outside the ladder rather than falling back', () => {
		expect(() => projectSchema.parse({ ...version5Row, productionStage: 'oscar' })).toThrow();
	});

	it('rejects a stage history entry that is missing its timestamp', () => {
		expect(() =>
			projectSchema.parse({ ...version5Row, stageHistory: [{ stage: 'outline' }] })
		).toThrow();
	});
});
