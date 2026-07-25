/** Timestamp and id helpers kept in a plain module so Svelte's reactivity lint
 * does not flag transient `new Date()` / crypto usage inside components. */

export function nowIso(): string {
	return new Date().toISOString();
}

export function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}
