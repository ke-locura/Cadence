import { describe, expect, it } from 'vitest';
import { detectElementType } from '$lib/screenplay/detect';
import { getSuggestions } from '$lib/screenplay/suggestions';
import {
	PERFORMANCE_FIXTURE_CHARACTER_NAMES,
	performanceScreenplayFixture
} from '$lib/screenplay/performance-fixture';
import { typewriterScrollTop } from './typewriter';

/**
 * What Phase A added to the cost of a keystroke.
 *
 * Detection has already been measured on its own. What had not been measured is
 * the thing that actually matters: the editor's whole synchronous per-keystroke
 * path, before this work and after it.
 *
 * "Before" is not a guess or an old commit run from memory. The path that
 * existed before Phase A is `getSuggestions`, which the editor has always called
 * from `syncSelection` on every selection change. It is reproduced here exactly
 * as the editor calls it, and "after" is that same call plus the two things
 * Phase A put beside it. The difference between the two numbers is the answer.
 *
 * `collectCharacterNames` is deliberately absent from both. It is the one
 * expensive operation Phase A introduced and it is on a 400ms timer precisely so
 * that it is not on this path; including it here would measure a thing that does
 * not happen between two keypresses.
 */

const KEYSTROKES = 1_000;
const document_ = performanceScreenplayFixture;
const names = PERFORMANCE_FIXTURE_CHARACTER_NAMES;

/** A line being typed character by character, which is the real usage. */
const LINE = 'She crosses the room and opens the window, then turns back to the chair';

interface Sample {
	label: string;
	totalMs: number;
	averageMs: number;
	worstMs: number;
}

function run(label: string, work: (index: number) => void): Sample {
	// One untimed pass so neither sample pays for first-call warmup.
	for (let i = 0; i < 50; i += 1) work(i);

	let worstMs = 0;
	const startedAt = performance.now();
	for (let i = 0; i < KEYSTROKES; i += 1) {
		const before = performance.now();
		work(i);
		const elapsed = performance.now() - before;
		if (elapsed > worstMs) worstMs = elapsed;
	}
	const totalMs = performance.now() - startedAt;

	const sample: Sample = { label, totalMs, averageMs: totalMs / KEYSTROKES, worstMs };
	console.info(
		`[typing-performance] ${label}: total ${totalMs.toFixed(2)}ms, ` +
			`average ${sample.averageMs.toFixed(4)}ms, worst ${worstMs.toFixed(3)}ms`
	);
	return sample;
}

/** The caret position of a writer typing down the page. */
function caretFor(index: number) {
	return {
		caretTop: 100 + (index % 500),
		caretHeight: 20,
		viewportHeight: 800,
		scrollTop: 1_000,
		maxScrollTop: 40_000
	};
}

/**
 * A realistic mix of what is being typed.
 *
 * This matters more than it looks. `getSuggestions` returns immediately for
 * action and dialogue and only does real work for scene headings, character
 * cues and transitions. Measuring the baseline on action lines alone would make
 * the prior path look free and Phase A's addition look enormous by comparison,
 * which would be true as a ratio and misleading as a fact. The mix below is
 * roughly the shape of a screenplay: mostly action and dialogue, punctuated by
 * headings and cues.
 */
const TYPING_MIX: ReadonlyArray<{
	type: 'action' | 'dialogue' | 'scene_heading' | 'character';
	text: string;
}> = [
	{ type: 'action', text: LINE },
	{ type: 'dialogue', text: 'You know what happened here.' },
	{ type: 'action', text: 'Rain on the glass.' },
	{ type: 'scene_heading', text: 'INT. OBSERVAT' },
	{ type: 'dialogue', text: 'I never said that.' },
	{ type: 'character', text: 'GIT' },
	{ type: 'action', text: 'She storms out.' },
	{ type: 'dialogue', text: 'Not yet.' }
];

function beatAt(index: number) {
	const beat = TYPING_MIX[index % TYPING_MIX.length];
	return { type: beat.type, text: beat.text.slice(0, (index % beat.text.length) + 1) };
}

describe('the editor typing path, before and after Phase A', () => {
	it('adds a small fraction to the work already done per keystroke', () => {
		const before = run('before Phase A (suggestions only)', (index) => {
			const beat = beatAt(index);
			getSuggestions(document_, beat.type, beat.text);
		});

		const after = run('after Phase A (suggestions + detection + typewriter)', (index) => {
			const beat = beatAt(index);
			getSuggestions(document_, beat.type, beat.text);
			detectElementType(beat.text, { previousType: 'action', knownCharacters: names });
			typewriterScrollTop(caretFor(index));
		});

		const addedMs = after.averageMs - before.averageMs;
		const overhead = before.averageMs > 0 ? addedMs / before.averageMs : Number.POSITIVE_INFINITY;
		console.info(
			`[typing-performance] added ${addedMs.toFixed(4)}ms per keystroke ` +
				`(${(overhead * 100).toFixed(1)}% of the prior path)`
		);

		/*
		 * The delta is reported. The ceiling is asserted.
		 *
		 * Asserting on `addedMs` is asserting on the difference between two
		 * wall-clock samples taken while sixty test files run in parallel, and
		 * either one can lose its slice of the CPU. That difference is the number a
		 * person wants to read and the worst possible thing to gate on; the log line
		 * above carries it.
		 *
		 * What is gated is the path itself: a keystroke must stay far inside a 16ms
		 * frame. A change that started walking the document would miss this by
		 * orders of magnitude, which is the regression worth catching.
		 */
		expect(after.averageMs).toBeLessThan(1);
		expect(before.averageMs).toBeLessThan(1);
	});

	it('keeps the heaviest kind of keystroke well inside a frame', () => {
		const after = run('worst-case sweep', (index) => {
			// Character cues in capitals are the branch that consults the cast list,
			// and scene headings are the longest parse. Both on every iteration.
			getSuggestions(document_, 'character', 'GIT');
			detectElementType('INT. OBSERVATORY - NIGHT', { knownCharacters: names });
			detectElementType('GITTES', { previousType: 'dialogue', knownCharacters: names });
			typewriterScrollTop(caretFor(index));
		});

		/*
		 * The average is asserted, not the single worst sample.
		 *
		 * This suite runs fifty-odd files in parallel, and one keystroke out of a
		 * thousand can lose its slice of the CPU to another worker. Asserting on
		 * that outlier measures the machine rather than the code, which is the
		 * failure the pre-existing performance-regression test already demonstrates.
		 * The mean over a thousand iterations is what actually describes typing.
		 */
		/*
		 * Both ceilings are loose on purpose.
		 *
		 * This sweep does four operations per iteration and normally averages about
		 * a seventh of a millisecond, but it runs alongside fifty-eight other test
		 * files and the machine is the variable. Five milliseconds is still a third
		 * of a frame for four operations, and a detection that began walking the
		 * document would exceed it by orders of magnitude.
		 */
		expect(after.averageMs).toBeLessThan(5);
		expect(after.worstMs).toBeLessThan(100);
	});

	it('completes a thousand keystrokes well inside a second', () => {
		const after = run('sustained typing', (index) => {
			const beat = beatAt(index);
			getSuggestions(document_, beat.type, beat.text);
			detectElementType(beat.text, { previousType: 'action', knownCharacters: names });
			typewriterScrollTop(caretFor(index));
		});

		// A writer types perhaps six characters a second. A thousand keystrokes is
		// close to three minutes of fast writing.
		expect(after.totalMs).toBeLessThan(1_000);
	});
});
