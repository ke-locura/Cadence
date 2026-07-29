import { describe, expect, it } from 'vitest';
import { computeDocumentStatistics, countWords } from './statistics';
import { estimatePageCount } from './pagination';
import { estimateRuntime } from './runtime';
import { shortScreenplay } from './fixtures';
import { createAction, createSceneHeading, createScriptDocument } from './factories';

describe('countWords', () => {
	it('counts whitespace-delimited words', () => {
		expect(countWords('')).toBe(0);
		expect(countWords('  hello   world ')).toBe(2);
	});
});

describe('computeDocumentStatistics', () => {
	it('derives document figures from the canonical document', () => {
		const stats = computeDocumentStatistics(shortScreenplay);
		expect(stats.scenes).toBe(1);
		expect(stats.dialogueCount).toBe(1);
		expect(stats.characterCount).toBe(1);
		expect(stats.totalWords).toBeGreaterThan(0);
		expect(stats.pages).toBeGreaterThanOrEqual(1);
	});

	/**
	 * The summary once used one-minute-per-page while the runtime panel used
	 * the weighted engine, so a writer saw two different running times for the
	 * same script. The summary now quotes the engine, always.
	 */
	it('quotes the runtime engine, so no surface can disagree with the runtime panel', () => {
		const stats = computeDocumentStatistics(shortScreenplay);
		expect(stats.estimatedRuntimeMinutes).toBe(
			estimateRuntime(shortScreenplay, stats.pages).minutes
		);
	});

	it('updates word count as content is added', () => {
		const before = computeDocumentStatistics(createScriptDocument({ elements: [] }));
		const after = computeDocumentStatistics(
			createScriptDocument({
				elements: [createAction({ id: 'a', position: 0, text: 'One two three four five.' })]
			})
		);
		expect(after.totalWords).toBe(before.totalWords + 5);
	});

	it('counts only screenplay scenes marked complete in the scene-card workflow', () => {
		const stats = computeDocumentStatistics(
			createScriptDocument({
				elements: [
					createSceneHeading({
						id: 'complete',
						position: 0,
						sceneId: 'scene-complete',
						metadata: { cardStatus: 'complete' }
					}),
					createSceneHeading({
						id: 'revised',
						position: 1,
						sceneId: 'scene-revised',
						metadata: { cardStatus: 'revised' }
					}),
					createSceneHeading({
						id: 'archived-complete',
						position: 2,
						sceneId: 'scene-archived',
						archived: true,
						metadata: { cardStatus: 'complete' }
					})
				]
			})
		);

		expect(stats.scenes).toBe(2);
		expect(stats.completedScenes).toBe(1);
	});
});

describe('estimatePageCount', () => {
	it('always returns at least one page', () => {
		expect(estimatePageCount(createScriptDocument({ elements: [] }))).toBe(1);
	});
});
