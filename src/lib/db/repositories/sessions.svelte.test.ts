import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../cadence-db';
import { computeSessionTotals, computeWritingPulse, saveSession } from './sessions';
import type { WritingSession } from '../cadence-db';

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

describe('computeWritingPulse', () => {
	function sessionOn(iso: string, overrides: Partial<WritingSession> = {}): WritingSession {
		return {
			id: `session-${iso}-${overrides.projectId ?? 'a'}`,
			projectId: 'project-a',
			startedAt: iso,
			endedAt: null,
			activeMs: 600_000,
			wordsAdded: 200,
			wordsRemoved: 0,
			scenesEdited: 1,
			pageCountStart: 0,
			pageCountEnd: 1,
			...overrides
		};
	}

	// Local noon avoids UTC/local drift: the pulse counts calendar days as the
	// writer's clock sees them.
	const noon = (day: number) => new Date(2026, 6, day, 12, 0, 0).toISOString();

	it('reports zeroes for a desk with no recorded sessions', async () => {
		expect(await computeWritingPulse(new Date(2026, 6, 23, 12))).toEqual({
			wordsToday: 0,
			activeMsToday: 0,
			streakDays: 0
		});
	});

	it('sums today across every project and counts consecutive days back', async () => {
		await saveSession(sessionOn(noon(23), { projectId: 'project-a' }));
		await saveSession(sessionOn(noon(23), { projectId: 'project-b', wordsAdded: 150 }));
		await saveSession(sessionOn(noon(22)));
		await saveSession(sessionOn(noon(21)));
		// A gap: the 19th wrote, the 20th did not.
		await saveSession(sessionOn(noon(19)));

		const pulse = await computeWritingPulse(new Date(2026, 6, 23, 18));
		expect(pulse.wordsToday).toBe(350);
		expect(pulse.activeMsToday).toBe(1_200_000);
		expect(pulse.streakDays).toBe(3);
	});

	it('does not break the streak while today is still blank', async () => {
		await saveSession(sessionOn(noon(22)));
		await saveSession(sessionOn(noon(21)));

		const pulse = await computeWritingPulse(new Date(2026, 6, 23, 9));
		expect(pulse.wordsToday).toBe(0);
		expect(pulse.streakDays).toBe(2);
	});

	it('ignores sessions that recorded no actual writing', async () => {
		await saveSession(sessionOn(noon(23), { wordsAdded: 0, activeMs: 0 }));
		const pulse = await computeWritingPulse(new Date(2026, 6, 23, 18));
		expect(pulse.streakDays).toBe(0);
	});
});
