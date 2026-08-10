/** Timestamp helper kept in a plain module so Svelte's reactivity lint does not
 * flag transient `new Date()` usage inside components. Identity generation lives
 * in `$lib/util/id`. */

export function nowIso(): string {
	return new Date().toISOString();
}

/** Epoch milliseconds. For measuring intervals, where a `Date` object is waste. */
export function nowMs(): number {
	return Date.now();
}

/** An ISO timestamp from epoch milliseconds, so a caller holding one clock
 * reading can both measure with it and record it, and the two cannot disagree. */
export function isoFromMs(milliseconds: number): string {
	return new Date(milliseconds).toISOString();
}
