import { describe, expect, it } from 'vitest';
import {
	DEFAULT_EYE_LEVEL,
	DEFAULT_THRESHOLD,
	scrollBehaviourFor,
	typewriterScrollTop
} from './typewriter';

const base = {
	caretHeight: 20,
	viewportHeight: 800,
	scrollTop: 1000,
	maxScrollTop: 5000
};

describe('keeping the line at eye level', () => {
	it('scrolls down when the writer has typed below eye level', () => {
		// Eye level is at 336px; the caret is far below it.
		const next = typewriterScrollTop({ ...base, caretTop: 700 });
		expect(next).not.toBeNull();
		expect(next!).toBeGreaterThan(base.scrollTop);
	});

	it('scrolls up when the caret is above eye level', () => {
		const next = typewriterScrollTop({ ...base, caretTop: 60 });
		expect(next).not.toBeNull();
		expect(next!).toBeLessThan(base.scrollTop);
	});

	it('puts the line where the eye-level fraction asks', () => {
		const next = typewriterScrollTop({ ...base, caretTop: 700, eyeLevel: 0.5 });
		// Caret middle 710, target 400, so the page moves by the 310 difference.
		expect(next).toBe(1000 + 310);
	});

	it('honours a different eye level', () => {
		const high = typewriterScrollTop({ ...base, caretTop: 700, eyeLevel: 0.25 });
		const low = typewriterScrollTop({ ...base, caretTop: 700, eyeLevel: 0.75 });
		expect(high!).toBeGreaterThan(low!);
	});
});

describe('not moving the page', () => {
	/** The property that stops typewriter mode being motion sickness. */
	it('does nothing while the line is already close enough', () => {
		const caretTop = base.viewportHeight * DEFAULT_EYE_LEVEL - base.caretHeight / 2;
		expect(typewriterScrollTop({ ...base, caretTop })).toBeNull();
		expect(typewriterScrollTop({ ...base, caretTop: caretTop + DEFAULT_THRESHOLD - 5 })).toBeNull();
	});

	it('moves once the drift passes the threshold', () => {
		const caretTop = base.viewportHeight * DEFAULT_EYE_LEVEL - base.caretHeight / 2;
		expect(
			typewriterScrollTop({ ...base, caretTop: caretTop + DEFAULT_THRESHOLD + 5 })
		).not.toBeNull();
	});

	it('does nothing when the document is too short to scroll', () => {
		expect(typewriterScrollTop({ ...base, caretTop: 700, maxScrollTop: 0 })).toBeNull();
	});

	/**
	 * The first and last screens cannot put the line at eye level. Asking anyway
	 * produces a page that requests a scroll on every keystroke, gets clamped,
	 * and asks again, which reads as a page that will not sit still.
	 */
	it('settles at the top of the screenplay instead of asking repeatedly', () => {
		const atTop = { ...base, scrollTop: 0, caretTop: 20 };
		expect(typewriterScrollTop(atTop)).toBeNull();
	});

	it('settles at the bottom of the screenplay', () => {
		const atBottom = { ...base, scrollTop: 5000, caretTop: 780 };
		expect(typewriterScrollTop(atBottom)).toBeNull();
	});

	it('never returns a position outside the scrollable range', () => {
		for (const caretTop of [-500, 0, 400, 800, 5000]) {
			const next = typewriterScrollTop({ ...base, caretTop });
			if (next !== null) {
				expect(next).toBeGreaterThanOrEqual(0);
				expect(next).toBeLessThanOrEqual(base.maxScrollTop);
			}
		}
	});
});

describe('a long screenplay', () => {
	/**
	 * The arithmetic must not depend on document length. This is what makes
	 * typewriter mode viable on a 150-page script: the cost is the same on page 2
	 * and page 140 because nothing here reads the document at all.
	 */
	it('behaves identically deep into a long document', () => {
		const early = typewriterScrollTop({ ...base, caretTop: 700, scrollTop: 500 });
		const late = typewriterScrollTop({
			...base,
			caretTop: 700,
			scrollTop: 90_000,
			maxScrollTop: 200_000
		});
		expect(early! - 500).toBe(late! - 90_000);
	});
});

describe('bad input', () => {
	it('does nothing rather than guessing', () => {
		expect(typewriterScrollTop({ ...base, caretTop: Number.NaN })).toBeNull();
		expect(typewriterScrollTop({ ...base, caretTop: 700, viewportHeight: 0 })).toBeNull();
	});
});

describe('reduced motion', () => {
	it('still follows the caret, but arrives instead of travelling', () => {
		expect(scrollBehaviourFor(true)).toBe('auto');
		expect(scrollBehaviourFor(false)).toBe('smooth');
	});
});
