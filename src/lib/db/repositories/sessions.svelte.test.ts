import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../cadence-db';
import { computeSessionTotals, saveSession } from './sessions';

beforeEach(async () => {
	await getDb().sessions.clear();
});

afterEach(async () => {
	await getDb().sessions.clear();
});

describe('computeSessionTotals', () => {
	it('reports positive page and word progress from sessions started today', async () => {
		await saveSession({
			id: 'today-growing',
			projectId: 'progress-project',
			startedAt: '2026-07-23T08:00:00.000Z',
			endedAt: '2026-07-23T09:00:00.000Z',
			activeMs: 3_600_000,
			wordsAdded: 420,
			wordsRemoved: 20,
			scenesEdited: 3,
			pageCountStart: 10,
			pageCountEnd: 13
		});
		await saveSession({
			id: 'today-shrinking',
			projectId: 'progress-project',
			startedAt: '2026-07-23T10:00:00.000Z',
			endedAt: null,
			activeMs: 60_000,
			wordsAdded: 12,
			wordsRemoved: 80,
			scenesEdited: 1,
			pageCountStart: 13,
			pageCountEnd: 12
		});
		await saveSession({
			id: 'previous-day',
			projectId: 'progress-project',
			startedAt: '2026-07-22T08:00:00.000Z',
			endedAt: '2026-07-22T08:30:00.000Z',
			activeMs: 1_800_000,
			wordsAdded: 900,
			wordsRemoved: 0,
			scenesEdited: 5,
			pageCountStart: 1,
			pageCountEnd: 8
		});

		const totals = await computeSessionTotals(
			'progress-project',
			new Date('2026-07-23T12:00:00.000Z')
		);

		expect(totals).toEqual({
			totalActiveMs: 5_460_000,
			todayActiveMs: 3_660_000,
			wordsAddedToday: 432,
			pagesAddedToday: 3
		});
	});
});
