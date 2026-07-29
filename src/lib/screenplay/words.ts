/**
 * Word counting, in its own leaf module so both the statistics summary and the
 * runtime engine can share one definition without importing each other.
 */

/** Count whitespace-delimited words in a string. */
export function countWords(text: string): number {
	const trimmed = text.trim();
	if (trimmed.length === 0) return 0;
	return trimmed.split(/\s+/).length;
}
