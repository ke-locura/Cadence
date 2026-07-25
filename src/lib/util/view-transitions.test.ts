import { describe, expect, it, vi } from 'vitest';
import {
	runViewTransition,
	safeViewTransitionName,
	type ViewTransitionDocument
} from './view-transitions';

describe('view transition fallback', () => {
	it('runs immediately when the API is unavailable', async () => {
		const update = vi.fn();
		await runViewTransition(update, undefined);
		expect(update).toHaveBeenCalledOnce();
	});

	it('runs through the native API when supported', async () => {
		const update = vi.fn();
		const target: ViewTransitionDocument = {
			startViewTransition: (callback) => {
				const updateCallbackDone = Promise.resolve(callback()).then(() => undefined);
				return { updateCallbackDone };
			}
		};
		await runViewTransition(update, target);
		expect(update).toHaveBeenCalledOnce();
	});

	it('sanitizes shared-element names into stable CSS identifiers', () => {
		expect(safeViewTransitionName('cadence-card', 'project / 12:A')).toBe(
			'cadence-card-project-12-A'
		);
	});
});
