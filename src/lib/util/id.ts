/**
 * The single identity generator for every Cadence record: projects, documents,
 * screenplay elements, snapshots, notes and comments.
 *
 * Screenplay data is long-lived and is copied between documents by duplicate,
 * import and scene-draft flows, so collisions are a correctness problem rather
 * than a cosmetic one. Callers that must guarantee freshness against a known set
 * of existing ids should still check the id against that set.
 */
export function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	// `crypto.randomUUID` is unavailable in insecure contexts and very old
	// browsers. Random suffix plus timestamp keeps ids unique in one session.
	return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}
