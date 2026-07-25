/** Timestamp helper kept in a plain module so Svelte's reactivity lint does not
 * flag transient `new Date()` usage inside components. Identity generation lives
 * in `$lib/util/id`. */

export function nowIso(): string {
	return new Date().toISOString();
}
