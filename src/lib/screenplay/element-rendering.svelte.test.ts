import { afterEach, describe, expect, it } from 'vitest';
import '$lib/styles/screenplay.css';
import { screenplayLayoutCssText } from './layout-style';

/**
 * That the new elements actually render as what they are.
 *
 * Asserting a class name would prove nothing: the bug this file exists for was
 * reported as "the stylesheet does not take effect", and a class-existence test
 * would have passed happily throughout. So these measure real geometry from a
 * real layout - where the text sits inside its block, how heavy it is, whether
 * the rule in the margin is drawn.
 *
 * The blocks are built by hand rather than driven through the editor because
 * what is under test is the stylesheet, not TipTap. The markup is exactly what
 * `ScreenplayBlock.renderHTML` emits: `sp-block sp-<type>`.
 */

let host: HTMLElement | null = null;

function render(type: string, text: string): HTMLElement {
	host = document.createElement('div');
	// The page carries the measure and indent custom properties the rules read.
	host.setAttribute('style', `${screenplayLayoutCssText()};position:absolute;top:0;left:0;`);

	const block = document.createElement('div');
	block.className = `sp-block sp-${type}`;
	block.textContent = text;
	host.append(block);
	document.body.append(host);
	return block;
}

/** Where the text actually sits inside the block it belongs to. */
function gaps(block: HTMLElement): { left: number; right: number; width: number } {
	const box = block.getBoundingClientRect();
	const range = document.createRange();
	range.selectNodeContents(block);
	const text = range.getBoundingClientRect();
	return {
		left: Math.round(text.left - box.left),
		right: Math.round(box.right - text.right),
		width: Math.round(box.width)
	};
}

afterEach(() => {
	host?.remove();
	host = null;
});

describe('centered', () => {
	/**
	 * The acceptance test, as geometry: the space to the left of the text and the
	 * space to its right are the same. A block that merely declares
	 * `text-align: center` while its text sits against the left edge fails this.
	 */
	it('sits the text symmetrically inside its block', () => {
		const block = render('centered', 'THE END OF SIDE ONE');
		const { left, right, width } = gaps(block);

		expect(width).toBeGreaterThan(100);
		expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
		// And it is genuinely inset, not merely balanced at zero.
		expect(left).toBeGreaterThan(10);
	});

	it('stays centred when the line is short', () => {
		const { left, right } = gaps(render('centered', 'THE END'));
		expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
	});

	it('reports centre alignment', () => {
		expect(getComputedStyle(render('centered', 'X')).textAlign).toBe('center');
	});
});

describe('action, for contrast', () => {
	/** The control. If action also centred, the centred test would prove nothing. */
	it('sits its text against the left edge', () => {
		const { left, right } = gaps(render('action', 'She crosses the room.'));
		expect(left).toBeLessThanOrEqual(2);
		expect(right).toBeGreaterThan(left + 20);
	});
});

describe('section', () => {
	it('is set as a heading rather than as body text', () => {
		const style = getComputedStyle(render('section', 'ACT ONE'));
		expect(Number(style.fontWeight)).toBeGreaterThanOrEqual(700);
		expect(style.textTransform).toBe('uppercase');
		expect(Number.parseFloat(style.letterSpacing)).toBeGreaterThan(0);
	});

	/**
	 * Writer-only content is marked by a rule in the margin rather than by
	 * colour, so the distinction survives greyscale and does not depend on hue.
	 */
	it('carries the writer-only rule in the margin', () => {
		const style = getComputedStyle(render('section', 'ACT ONE'));
		expect(Number.parseFloat(style.borderLeftWidth)).toBeGreaterThan(0);
	});

	it('is separated from what precedes it', () => {
		const style = getComputedStyle(render('section', 'ACT ONE'));
		expect(Number.parseFloat(style.marginTop)).toBeGreaterThan(0);
	});
});

describe('lyrics', () => {
	it('is set in italic on the dialogue measure', () => {
		const block = render('lyrics', 'And the river keeps its counsel');
		const style = getComputedStyle(block);
		expect(style.fontStyle).toBe('italic');
		// Narrower than the action measure, which is what puts a song on the page.
		const action = render('action', 'x');
		expect(block.getBoundingClientRect().width).toBeLessThan(action.getBoundingClientRect().width);
	});

	it('preserves the line breaks a verse depends on', () => {
		expect(getComputedStyle(render('lyrics', 'one\ntwo')).whiteSpace).toBe('pre-wrap');
	});
});
