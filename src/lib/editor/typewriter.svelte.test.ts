import { afterEach, describe, expect, it } from 'vitest';
import { applyTypewriterScroll, DEFAULT_EYE_LEVEL } from './typewriter';
import { APP_SHORTCUTS, findCollisions, matches, shortcut } from '$lib/shortcuts/registry';

/**
 * Typewriter mode against a real scroll container.
 *
 * The arithmetic is covered by unit tests. What is covered here is everything
 * those cannot see: that a genuine element with genuine metrics actually moves,
 * that it stops moving when it should, and that the behaviour handed to
 * `scrollTo` changes when the writer has asked for less motion.
 *
 * Nothing here is mocked away. The container is in the document, the heights
 * are measured by the browser, and `scrollTo` is the browser's own. The only
 * substitution is `scrollTo` itself in the tests that need to observe the
 * behaviour argument, because a smooth scroll is asynchronous and its
 * `behavior` is not readable afterwards.
 */

const LINE_HEIGHT = 24;

interface Harness {
	scroller: HTMLElement;
	/** The viewport-relative box of the line at a given index. */
	caretAt(lineIndex: number): { top: number; bottom: number };
	cleanup(): void;
}

function buildScroller(lines = 400, viewportHeight = 600): Harness {
	const scroller = document.createElement('div');
	scroller.style.cssText = `height:${viewportHeight}px;overflow-y:auto;position:absolute;top:0;left:0;width:400px;`;

	const content = document.createElement('div');
	for (let i = 0; i < lines; i += 1) {
		const line = document.createElement('p');
		line.textContent = `Line ${i}`;
		line.style.cssText = `height:${LINE_HEIGHT}px;margin:0;line-height:${LINE_HEIGHT}px;`;
		content.append(line);
	}
	scroller.append(content);
	document.body.append(scroller);

	return {
		scroller,
		caretAt(lineIndex) {
			const box = scroller.getBoundingClientRect();
			// Where that line sits right now, given the current scroll position.
			const top = box.top + lineIndex * LINE_HEIGHT - scroller.scrollTop;
			return { top, bottom: top + LINE_HEIGHT };
		},
		cleanup() {
			scroller.remove();
		}
	};
}

let harness: Harness | null = null;

afterEach(() => {
	harness?.cleanup();
	harness = null;
});

describe('positioning the writing line', () => {
	it('scrolls a line near the bottom up towards eye level', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;

		// Line 23 sits at 552px, near the bottom of a 600px viewport.
		const moved = applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: true });

		expect(moved).not.toBeNull();
		expect(scroller.scrollTop).toBeGreaterThan(0);
	});

	it('leaves the line at roughly the configured eye level', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;

		applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: true });

		// Where the line ended up inside the viewport, measured afresh.
		const box = scroller.getBoundingClientRect();
		const settled = caretAt(23).top - box.top;
		const target = scroller.clientHeight * DEFAULT_EYE_LEVEL;
		expect(Math.abs(settled - target)).toBeLessThan(LINE_HEIGHT * 2);
	});

	it('scrolls back up when the writer moves to an earlier line', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 2000;

		const before = scroller.scrollTop;
		applyTypewriterScroll(scroller, caretAt(40), { reducedMotion: true });
		expect(scroller.scrollTop).toBeLessThan(before);
	});
});

describe('stability', () => {
	/**
	 * The failure that would make typewriter mode unusable: a page that scrolls
	 * on every keystroke. Once settled, an adjacent line must not move it.
	 */
	it('does not move again for a neighbouring line', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;
		applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: true });
		const settled = scroller.scrollTop;

		expect(applyTypewriterScroll(scroller, caretAt(24), { reducedMotion: true })).toBeNull();
		expect(applyTypewriterScroll(scroller, caretAt(22), { reducedMotion: true })).toBeNull();
		expect(scroller.scrollTop).toBe(settled);
	});

	it('does not drift when the same line is reported repeatedly', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;
		applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: true });
		const settled = scroller.scrollTop;

		for (let i = 0; i < 20; i += 1) {
			applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: true });
		}
		expect(scroller.scrollTop).toBe(settled);
	});

	it('settles on the first screen instead of fighting the top of the document', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;

		// Line 2 cannot reach eye level; the page is already as high as it goes.
		expect(applyTypewriterScroll(scroller, caretAt(2), { reducedMotion: true })).toBeNull();
		expect(scroller.scrollTop).toBe(0);
	});

	it('settles on the last screen', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight;
		const bottom = scroller.scrollTop;

		applyTypewriterScroll(scroller, caretAt(399), { reducedMotion: true });
		expect(scroller.scrollTop).toBe(bottom);
	});
});

describe('a long screenplay', () => {
	it('stays stable deep into a long document', () => {
		harness = buildScroller(6_000);
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 60_000;

		applyTypewriterScroll(scroller, caretAt(2_520), { reducedMotion: true });
		const settled = scroller.scrollTop;
		expect(applyTypewriterScroll(scroller, caretAt(2_521), { reducedMotion: true })).toBeNull();
		expect(scroller.scrollTop).toBe(settled);
	});

	it('never scrolls outside the document', () => {
		harness = buildScroller(6_000);
		const { scroller, caretAt } = harness;
		const max = scroller.scrollHeight - scroller.clientHeight;

		for (const line of [0, 1, 500, 3_000, 5_999]) {
			scroller.scrollTop = Math.min(max, line * LINE_HEIGHT);
			applyTypewriterScroll(scroller, caretAt(line), { reducedMotion: true });
			expect(scroller.scrollTop).toBeGreaterThanOrEqual(0);
			expect(scroller.scrollTop).toBeLessThanOrEqual(max);
		}
	});
});

describe('reduced motion', () => {
	/**
	 * The page must still follow the caret; what changes is that it arrives
	 * rather than travels. Observed at the call, because a smooth scroll is
	 * asynchronous and its behaviour cannot be read back off the element.
	 */
	it('scrolls instantly when less motion is asked for', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;

		const seen: ScrollBehavior[] = [];
		const real = scroller.scrollTo.bind(scroller);
		scroller.scrollTo = ((options: ScrollToOptions) => {
			seen.push(options.behavior as ScrollBehavior);
			real(options);
		}) as typeof scroller.scrollTo;

		applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: true });
		expect(seen).toEqual(['auto']);
		expect(scroller.scrollTop).toBeGreaterThan(0);
	});

	it('scrolls smoothly when motion is welcome', () => {
		harness = buildScroller();
		const { scroller, caretAt } = harness;
		scroller.scrollTop = 0;

		const seen: ScrollBehavior[] = [];
		scroller.scrollTo = ((options: ScrollToOptions) => {
			seen.push(options.behavior as ScrollBehavior);
		}) as typeof scroller.scrollTo;

		applyTypewriterScroll(scroller, caretAt(23), { reducedMotion: false });
		expect(seen).toEqual(['smooth']);
	});
});

describe('the typewriter shortcut', () => {
	it('is registered and collision-free', () => {
		expect(findCollisions()).toEqual([]);
		expect(APP_SHORTCUTS.some((entry) => entry.id === 'typewriter')).toBe(true);
	});

	it('answers to Mod+Alt+T and nothing near it', () => {
		const chord = shortcut('typewriter').chord;
		const press = (init: Partial<KeyboardEvent>) =>
			({
				key: 't',
				ctrlKey: false,
				metaKey: false,
				shiftKey: false,
				altKey: false,
				...init
			}) as KeyboardEvent;

		expect(matches(press({ ctrlKey: true, altKey: true }), chord)).toBe(true);
		expect(matches(press({ ctrlKey: true }), chord)).toBe(false);
		// The chord browsers reopen a closed tab with, deliberately avoided.
		expect(matches(press({ ctrlKey: true, shiftKey: true }), chord)).toBe(false);
	});
});
