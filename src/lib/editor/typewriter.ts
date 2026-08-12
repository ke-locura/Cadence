/**
 * Typewriter mode: keeping the line being written at eye level.
 *
 * Not focus mode. Focus mode takes the room away; typewriter mode moves the
 * page so the writer's eyes and hands stay still. A writer who has typed to the
 * bottom of the screen is reading at a different angle than they were an hour
 * ago, and typewriter mode is the fix for that specifically.
 *
 * The arithmetic lives here, apart from the editor, for two reasons. It is the
 * part that can be wrong - off by a scrollbar, oscillating, fighting the writer
 * who has scrolled somewhere deliberately - and it is the part that can be
 * tested without a browser.
 *
 * The rule that keeps it from becoming a nuisance: it returns null far more
 * often than it returns a number. A scroll that is not needed must not happen,
 * because a scroll that happens on every keystroke is motion sickness.
 */

export interface TypewriterInput {
	/** Caret top, in pixels, relative to the scroll container's viewport. */
	caretTop: number;
	/** Height of the caret's line. */
	caretHeight: number;
	/** Visible height of the scroll container. */
	viewportHeight: number;
	/** Where the container is scrolled to now. */
	scrollTop: number;
	/** The furthest it can scroll. */
	maxScrollTop: number;
	/**
	 * Where the writing line should sit, as a fraction of the viewport.
	 *
	 * 0.5 is the middle. Slightly above centre reads better, because the text
	 * being written wants a little more room beneath it than above it, so the
	 * default is a shade under half.
	 */
	eyeLevel?: number;
	/**
	 * How far the line may drift before it is worth moving the page, in pixels.
	 *
	 * This is what stops a scroll on every keystroke. Below the threshold the
	 * line is close enough and the page stays exactly where it is.
	 */
	threshold?: number;
}

export const DEFAULT_EYE_LEVEL = 0.42;
/** A little over two lines of screenplay at ordinary size. */
export const DEFAULT_THRESHOLD = 48;

/**
 * The scroll position that would put the writing line at eye level, or null
 * when the page should not move.
 *
 * Null is returned when the line is already close enough, when the requested
 * position is where the container already is, and when the container cannot
 * scroll at all. Callers are expected to do nothing at all on null rather than
 * scrolling to the current position, which would still cancel a smooth scroll
 * already in flight.
 */
export function typewriterScrollTop(input: TypewriterInput): number | null {
	const {
		caretTop,
		caretHeight,
		viewportHeight,
		scrollTop,
		maxScrollTop,
		eyeLevel = DEFAULT_EYE_LEVEL,
		threshold = DEFAULT_THRESHOLD
	} = input;

	if (!Number.isFinite(caretTop) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
		return null;
	}
	if (maxScrollTop <= 0) return null;

	// Where we want the line's middle to sit inside the viewport.
	const target = viewportHeight * clamp(eyeLevel, 0, 1);
	const caretMiddle = caretTop + caretHeight / 2;
	const drift = caretMiddle - target;

	if (Math.abs(drift) < threshold) return null;

	const desired = clamp(Math.round(scrollTop + drift), 0, maxScrollTop);

	// Already there, or as near as the container can get. Moving would be a
	// no-op scroll that still interrupts one in progress.
	if (Math.abs(desired - scrollTop) < 1) return null;

	/*
	 * At the very top and very bottom the page simply cannot put the line at eye
	 * level, and trying produces a page that refuses to sit still: every
	 * keystroke asks for a scroll, the container clamps it, and the request comes
	 * back next keystroke. Clamping to a no-op here is what makes the first and
	 * last screens of a screenplay behave.
	 */
	if (desired === 0 && scrollTop === 0) return null;
	if (desired === maxScrollTop && scrollTop === maxScrollTop) return null;

	return desired;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/**
 * How to move: animated, or immediately.
 *
 * A writer who has asked for less motion has asked for exactly this: the page
 * still follows the caret, because that is the feature, but it arrives rather
 * than travels.
 */
export function scrollBehaviourFor(prefersReducedMotion: boolean): ScrollBehavior {
	return prefersReducedMotion ? 'auto' : 'smooth';
}

/** Whether the writer has asked the system for less motion. */
export function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

/** The caret's box, as `coordsAtPos` reports it: viewport coordinates. */
export interface CaretRect {
	top: number;
	bottom: number;
}

export interface ApplyOptions {
	eyeLevel?: number;
	threshold?: number;
	/** Injectable so the decision can be exercised without changing the OS. */
	reducedMotion?: boolean;
}

/**
 * Move the page so the writing line sits at eye level, if it should move.
 *
 * Separated from the editor because this is the part with a real DOM in it, and
 * therefore the part worth testing against a real scroll container rather than
 * against a description of one. Returns the position scrolled to, or null when
 * nothing happened, which is what the tests assert on: a typewriter mode that
 * scrolls when it should do nothing is the failure mode that matters.
 */
export function applyTypewriterScroll(
	scroller: HTMLElement,
	caret: CaretRect,
	options: ApplyOptions = {}
): number | null {
	const box = scroller.getBoundingClientRect();
	const next = typewriterScrollTop({
		caretTop: caret.top - box.top,
		caretHeight: Math.max(1, caret.bottom - caret.top),
		viewportHeight: scroller.clientHeight,
		scrollTop: scroller.scrollTop,
		maxScrollTop: scroller.scrollHeight - scroller.clientHeight,
		eyeLevel: options.eyeLevel,
		threshold: options.threshold
	});
	if (next === null) return null;

	scroller.scrollTo({
		top: next,
		behavior: scrollBehaviourFor(options.reducedMotion ?? prefersReducedMotion())
	});
	return next;
}
