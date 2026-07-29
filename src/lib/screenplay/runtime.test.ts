import { describe, expect, it } from 'vitest';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createTransition
} from './factories';
import { emptyDocument, shortScreenplay } from './fixtures';
import { estimateRuntime, formatRuntime, RUNTIME_PACE_COPY, type RuntimeEstimate } from './runtime';
import type { ScreenplayElement, ScriptDocument } from './types';

const TS = '2026-01-01T00:00:00.000Z';

/**
 * Fixtures use real English words. Word *length* matters here: the engine
 * compares itself against a page count, and pagination measures characters, so
 * a fixture built from four-letter filler packs about twice as many words onto
 * a page as real prose and silently invalidates every pacing assertion.
 */
const LEXICON =
	'the light falls across broken glass and she waits without moving toward another quiet door'.split(
		' '
	);

function words(count: number): string {
	return Array.from({ length: count }, (_, index) => LEXICON[index % LEXICON.length]).join(' ');
}

function documentOf(elements: ScreenplayElement[]): ScriptDocument {
	return createScriptDocument({
		id: 'doc-runtime',
		projectId: 'proj-runtime',
		title: 'Runtime Fixture',
		createdAt: TS,
		updatedAt: TS,
		elements: elements.map((element, index) => ({ ...element, position: index }))
	});
}

/** A scene of back-and-forth dialogue, `lineWords` per line. */
function dialogueScene(id: string, exchanges: number, lineWords = 11): ScreenplayElement[] {
	const out: ScreenplayElement[] = [
		createSceneHeading({ id: `${id}h`, sceneId: id, text: 'INT. ROOM - DAY', createdAt: TS })
	];
	for (let index = 0; index < exchanges; index += 1) {
		out.push(
			createCharacterCue({
				id: `${id}c${index}`,
				sceneId: id,
				text: index % 2 ? 'MAYA' : 'DEV',
				createdAt: TS
			})
		);
		out.push(
			createDialogue({
				id: `${id}d${index}`,
				sceneId: id,
				text: words(lineWords),
				createdAt: TS
			})
		);
	}
	return out;
}

/** A wordless scene of description, `paragraphWords` per paragraph. */
function actionScene(
	id: string,
	paragraphs: number,
	heading = 'EXT. STREET - DAY',
	paragraphWords = 32
): ScreenplayElement[] {
	const out: ScreenplayElement[] = [
		createSceneHeading({ id: `${id}h`, sceneId: id, text: heading, createdAt: TS })
	];
	for (let index = 0; index < paragraphs; index += 1) {
		out.push(
			createAction({
				id: `${id}a${index}`,
				sceneId: id,
				text: words(paragraphWords),
				createdAt: TS
			})
		);
	}
	return out;
}

function repeat(count: number, build: (index: number) => ScreenplayElement[]): ScreenplayElement[] {
	return Array.from({ length: count }, (_, index) => build(index)).flat();
}

/** Seconds of screen time per page: the quantity the one-page rule fixes at 60. */
function secondsPerPage(estimate: RuntimeEstimate): number {
	return estimate.totalSeconds / estimate.pages;
}

describe('estimateRuntime', () => {
	it('returns a zeroed estimate for an empty screenplay instead of throwing', () => {
		const estimate = estimateRuntime(emptyDocument);
		expect(estimate.minutes).toBe(0);
		expect(estimate.scenes).toBe(0);
		expect(estimate.breakdown.every((entry) => entry.seconds === 0)).toBe(true);
	});

	/** "0 min" for a page of real work reads as a broken feature, not a short script. */
	it('never reports zero minutes for a screenplay that has content', () => {
		const estimate = estimateRuntime(shortScreenplay);
		expect(estimate.minutes).toBeGreaterThan(0);
		expect(estimate.rangeMinutes.low).toBeLessThanOrEqual(estimate.minutes);
		expect(estimate.rangeMinutes.high).toBeGreaterThanOrEqual(estimate.minutes);
	});

	/**
	 * The reason the engine exists. A page of description plays longer than a
	 * page of dialogue, which is exactly what one-page-per-minute cannot say.
	 *
	 * Note this is a claim about pages, not words. Per *word* action is quicker,
	 * because description fills the full measure while dialogue is indented to a
	 * narrow column: ~300 words of action fit where ~140 words of dialogue do.
	 */
	it('plays a page of action slower than a page of dialogue', () => {
		const dialogue = estimateRuntime(documentOf(repeat(30, (i) => dialogueScene(`s${i}`, 12))));
		const action = estimateRuntime(documentOf(repeat(30, (i) => actionScene(`s${i}`, 5))));
		expect(secondsPerPage(action)).toBeGreaterThan(secondsPerPage(dialogue));
	});

	it('reports the word count it priced, consistent with its own densities', () => {
		const estimate = estimateRuntime(documentOf(repeat(10, (i) => dialogueScene(`s${i}`, 8))));
		expect(estimate.words).toBeGreaterThan(0);
		// The two density shares are fractions of this same total, so together
		// with it they reconstruct the absolute dialogue and action word counts.
		const dialogueWords = estimate.words * estimate.dialogueDensity;
		const actionWords = estimate.words * estimate.actionDensity;
		expect(Math.round(dialogueWords + actionWords)).toBeLessThanOrEqual(estimate.words);
		expect(estimateRuntime(emptyDocument).words).toBe(0);
	});

	it('reports the mix that produced the estimate', () => {
		const estimate = estimateRuntime(documentOf(dialogueScene('s1', 20)));
		expect(estimate.dialogueDensity).toBeGreaterThan(0.9);
		expect(estimate.actionDensity).toBe(0);
	});

	it('compresses a montage rather than timing it scene by scene', () => {
		const plain = estimateRuntime(documentOf(actionScene('s1', 6, 'INT. GYM - DAY')));
		const montage = estimateRuntime(
			documentOf(actionScene('s1', 6, 'MONTAGE - TRAINING FOR THE FIGHT'))
		);
		expect(montage.totalSeconds).toBeLessThan(plain.totalSeconds);
		expect(montage.montageScenes).toBe(1);
	});

	it('recognises "series of shots" and "intercut" as montages too', () => {
		expect(
			estimateRuntime(documentOf(actionScene('s1', 4, 'SERIES OF SHOTS - THE CITY WAKES')))
				.montageScenes
		).toBe(1);
		expect(
			estimateRuntime(documentOf(actionScene('s1', 4, 'INTERCUT - PHONE CALL'))).montageScenes
		).toBe(1);
	});

	/** A held wordless beat plays far longer than its handful of words reads. */
	it('expands a sparse silent scene', () => {
		const sparse = estimateRuntime(documentOf(actionScene('s1', 1, 'EXT. ROAD - DUSK', 10)));
		expect(sparse.silentScenes).toBe(1);
		expect(sparse.totalSeconds).toBeGreaterThan(0);
	});

	/**
	 * Dense wordless action is already priced correctly by the action rate.
	 * Expanding it as well would count the same slowness twice.
	 */
	it('does not expand dense wordless action', () => {
		expect(estimateRuntime(documentOf(actionScene('s1', 8))).silentScenes).toBe(0);
	});

	it('does not both compress and expand the same silent montage', () => {
		const estimate = estimateRuntime(
			documentOf(actionScene('s1', 1, 'MONTAGE - THE LONG WINTER', 10))
		);
		expect(estimate.montageScenes).toBe(1);
		expect(estimate.silentScenes).toBe(0);
	});

	it('charges a held beat for a marked transition', () => {
		const plain = estimateRuntime(documentOf(actionScene('s1', 4)));
		const withTransition = estimateRuntime(
			documentOf([
				...actionScene('s1', 4),
				createTransition({ id: 't1', sceneId: 's1', text: 'SMASH CUT TO:', createdAt: TS })
			])
		);
		expect(withTransition.totalSeconds).toBeGreaterThan(plain.totalSeconds);
	});

	it('counts a parenthetical as a pause, not as spoken words', () => {
		const base = estimateRuntime(documentOf(dialogueScene('s1', 10)));
		const withParenthetical = estimateRuntime(
			documentOf([
				...dialogueScene('s1', 10),
				createParenthetical({
					id: 'p1',
					sceneId: 's1',
					text: '(quietly, after a long beat)',
					createdAt: TS
				})
			])
		);
		const added = withParenthetical.totalSeconds - base.totalSeconds;
		// Well under the ~2s those five words would take if they were spoken.
		expect(added).toBeGreaterThan(0);
		expect(added).toBeLessThan(2);
	});

	it('prices many short scenes above one long scene of the same length', () => {
		const many = estimateRuntime(
			documentOf(repeat(12, (i) => actionScene(`s${i}`, 1, undefined, 25)))
		);
		const one = estimateRuntime(documentOf(actionScene('s0', 12, undefined, 25)));
		expect(many.totalSeconds).toBeGreaterThan(one.totalSeconds);
	});

	it('ignores archived elements, which never reach the screen', () => {
		const live = estimateRuntime(documentOf(dialogueScene('s1', 12)));
		const withArchived = estimateRuntime(
			documentOf([
				...dialogueScene('s1', 12),
				createAction({ id: 'gone', sceneId: 's1', text: words(800), archived: true, createdAt: TS })
			])
		);
		expect(withArchived.totalSeconds).toBe(live.totalSeconds);
	});

	it('still times material written before the first scene heading', () => {
		const estimate = estimateRuntime(
			documentOf([createAction({ id: 'a1', text: words(200), createdAt: TS })])
		);
		expect(estimate.totalSeconds).toBeGreaterThan(0);
		expect(estimate.scenes).toBe(0);
	});

	it('breaks the estimate down into shares that sum to the whole', () => {
		const estimate = estimateRuntime(
			documentOf([...dialogueScene('s1', 10), ...actionScene('s2', 4)])
		);
		expect(estimate.breakdown.reduce((sum, entry) => sum + entry.share, 0)).toBeCloseTo(1, 5);
		expect(estimate.breakdown.map((entry) => entry.label)).toEqual([
			'Dialogue',
			'Action',
			'Scene structure'
		]);
	});
});

describe('confidence', () => {
	it('is lower for a fragment than for a feature-length script', () => {
		const fragment = estimateRuntime(documentOf(dialogueScene('s1', 4)));
		const feature = estimateRuntime(
			documentOf(
				repeat(60, (i) => (i % 2 === 0 ? dialogueScene(`s${i}`, 12) : actionScene(`s${i}`, 4)))
			)
		);
		expect(feature.confidence).toBeGreaterThan(fragment.confidence);
	});

	it('never claims certainty and never claims nothing', () => {
		const feature = estimateRuntime(
			documentOf(
				repeat(90, (i) => (i % 2 === 0 ? dialogueScene(`s${i}`, 14) : actionScene(`s${i}`, 5)))
			)
		);
		expect(feature.confidence).toBeLessThanOrEqual(0.96);
		expect(estimateRuntime(documentOf(dialogueScene('s1', 1))).confidence).toBeGreaterThanOrEqual(
			0.35
		);
	});

	it('widens the range when confidence is lower', () => {
		const fragment = estimateRuntime(documentOf(repeat(4, (i) => dialogueScene(`s${i}`, 6))));
		const feature = estimateRuntime(
			documentOf(
				repeat(70, (i) => (i % 2 === 0 ? dialogueScene(`s${i}`, 12) : actionScene(`s${i}`, 4)))
			)
		);
		const spreadOf = (estimate: RuntimeEstimate) =>
			(estimate.rangeMinutes.high - estimate.rangeMinutes.low) / Math.max(1, estimate.minutes);
		expect(spreadOf(fragment)).toBeGreaterThan(spreadOf(feature));
	});
});

describe('pace', () => {
	it('calls rapid short exchanges brisk', () => {
		// Clipped dialogue leaves a lot of white space, so pages turn faster.
		const estimate = estimateRuntime(documentOf(repeat(40, (i) => dialogueScene(`s${i}`, 14, 5))));
		expect(estimate.pace).toBe('brisk');
	});

	it('calls an ordinary dialogue-and-action script balanced', () => {
		const estimate = estimateRuntime(
			documentOf(
				repeat(40, (i) => (i % 2 ? dialogueScene(`s${i}`, 11, 10) : actionScene(`s${i}`, 4)))
			)
		);
		expect(estimate.pace).toBe('balanced');
	});

	it('calls a description-led script measured', () => {
		const estimate = estimateRuntime(documentOf(repeat(40, (i) => actionScene(`s${i}`, 5))));
		expect(estimate.pace).toBe('measured');
	});

	it('describes every pace it can report', () => {
		for (const pace of ['brisk', 'balanced', 'measured'] as const) {
			expect(RUNTIME_PACE_COPY[pace]).toBeTruthy();
		}
	});
});

describe('formatRuntime', () => {
	it('reads as minutes below an hour', () => {
		expect(formatRuntime(0)).toBe('0 min');
		expect(formatRuntime(48)).toBe('48 min');
		expect(formatRuntime(59)).toBe('59 min');
	});

	it('reads as hours and minutes above an hour', () => {
		expect(formatRuntime(60)).toBe('1 h');
		expect(formatRuntime(112)).toBe('1 h 52 m');
		expect(formatRuntime(120)).toBe('2 h');
	});
});
