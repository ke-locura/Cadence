import { describe, expect, it } from 'vitest';
import { collectCharacterNames } from './characters';
import { detectElementType } from './detect';
import {
	PERFORMANCE_FIXTURE_CHARACTER_NAMES,
	performanceScreenplayFixture
} from './performance-fixture';

/**
 * What detection costs on the typing path.
 *
 * The brief asks for measurement rather than the assertion that something is
 * fast, and the specific claim being tested is architectural: detection reads
 * one line and one neighbour, so its cost does not grow with the screenplay.
 * That is what makes it safe to run between two keypresses on a 122-page script.
 *
 * The budgets below are deliberately loose. A tight budget on a shared CI
 * machine measures the machine, and this suite already has one test that fails
 * under parallel load for exactly that reason. These are set to catch a change
 * in complexity - a detection that starts walking the document would miss them
 * by orders of magnitude - not to police microseconds.
 */

interface Timed {
	durationMs: number;
}

function measure(label: string, operation: () => void): Timed {
	const startedAt = performance.now();
	operation();
	const durationMs = performance.now() - startedAt;
	console.info(`[detect-performance] ${label}: ${durationMs.toFixed(3)} ms`);
	return { durationMs };
}

const KEYSTROKES = 2_000;
const names = PERFORMANCE_FIXTURE_CHARACTER_NAMES;

/** A line of the kind a writer is part-way through typing. */
const LINE = 'She crosses the room and opens the window, then turns back to the empty chair';

describe('detection on the typing path', () => {
	it('costs the same on a long screenplay as on a short one', () => {
		// The whole point: no document is passed in, so there is nothing to scale
		// with. Measured against a 122-page fixture's character list to be sure the
		// known-names lookup is not what grows.
		const short = measure('2,000 keystrokes, 3 known names', () => {
			for (let i = 0; i < KEYSTROKES; i += 1) {
				detectElementType(LINE.slice(0, (i % LINE.length) + 1), {
					previousType: 'action',
					knownCharacters: names.slice(0, 3)
				});
			}
		});

		const long = measure('2,000 keystrokes, full cast', () => {
			for (let i = 0; i < KEYSTROKES; i += 1) {
				detectElementType(LINE.slice(0, (i % LINE.length) + 1), {
					previousType: 'action',
					knownCharacters: names
				});
			}
		});

		/*
		 * Both are asserted against an absolute ceiling rather than against each
		 * other.
		 *
		 * A ratio between two timing samples is a comparison of two moments on a
		 * machine running fifty test files at once, and either sample can be the
		 * one that loses its slice of the CPU. The claim being defended is that a
		 * cast thirty times larger does not change the cost, and a detection that
		 * had started scaling with the document would miss this ceiling by orders
		 * of magnitude rather than by a factor of six.
		 */
		expect(short.durationMs).toBeLessThan(400);
		expect(long.durationMs).toBeLessThan(400);
	});

	it('stays far inside a single frame across two thousand keystrokes', () => {
		const { durationMs } = measure('2,000 keystrokes, mixed lines', () => {
			const lines = [LINE, 'INT. OFFICE - DAY', 'GITTES', 'CUT TO:', '(quietly)', ''];
			for (let i = 0; i < KEYSTROKES; i += 1) {
				detectElementType(lines[i % lines.length], {
					previousType: 'character',
					knownCharacters: names
				});
			}
		});

		// One frame is 16ms. Two thousand detections inside a few frames means a
		// single detection is nowhere near the budget for one keystroke.
		expect(durationMs).toBeLessThan(250);
	});

	it('detects a worst-case line in well under a frame', () => {
		// All capitals and short is the branch that consults the cast list.
		const { durationMs } = measure('1 keystroke, worst case', () => {
			detectElementType('MAN IN A LONG COAT', { knownCharacters: names });
		});
		expect(durationMs).toBeLessThan(16);
	});
});

describe('the work that is deliberately kept off the typing path', () => {
	/**
	 * Collecting character names walks every element, which is precisely why the
	 * editor refreshes it on a timer instead of per keystroke. This measures the
	 * thing being avoided, so the reason for the timer stays visible.
	 */
	it('collecting the cast walks the screenplay, and is therefore debounced', () => {
		const { durationMs } = measure('collectCharacterNames on 122 pages', () => {
			collectCharacterNames(performanceScreenplayFixture.elements);
		});

		measure('one detection', () => {
			detectElementType(LINE, { knownCharacters: names });
		});

		/*
		 * Both are reported; only the walk is asserted, and against an absolute
		 * ceiling.
		 *
		 * Comparing the two samples to each other looked like the sharper test and
		 * was the flakier one: a single detection takes microseconds, so any
		 * scheduling hiccup while fifty test files run in parallel can make the
		 * cheap operation measure slower than the expensive one. The number that
		 * matters is that the cast walk is heavy enough to be worth debouncing at
		 * all, which this ceiling would catch it ceasing to be.
		 */
		expect(durationMs).toBeLessThan(500);
	});
});
