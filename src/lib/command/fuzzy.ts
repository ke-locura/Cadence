/**
 * Matching what the writer typed against what Cadence can do.
 *
 * One matcher, used by the command palette, quick open and entity search, so
 * that typing "chr" finds the same things in all three and ranking never
 * disagrees between two surfaces showing the same list.
 *
 * The rule behind the scoring: a writer typing three letters into a palette is
 * aiming at something specific and already knows roughly what it is called.
 * Prefixes beat word starts, word starts beat scattered letters, and a
 * scattered match that spans half the string is barely a match at all. That
 * ordering matters more than the absolute numbers.
 */

export interface FuzzyMatch {
	/** Higher is better. Zero means no match at all. */
	score: number;
	/** Indices in the haystack that the needle matched, for highlighting. */
	positions: readonly number[];
}

const NO_MATCH: FuzzyMatch = { score: 0, positions: [] };

/** Word boundaries a writer thinks in: spaces, punctuation, camel humps. */
function isBoundary(text: string, index: number): boolean {
	if (index === 0) return true;
	const previous = text[index - 1];
	if (/[\s\-_./:(]/u.test(previous)) return true;
	// A capital following a lowercase starts a word in "BeatBoard".
	return /[a-z]/u.test(previous) && /[A-Z]/u.test(text[index]);
}

/**
 * Score `needle` against `haystack`.
 *
 * An empty needle matches everything at a neutral score, which is what makes an
 * empty palette show its default list rather than nothing.
 */
export function fuzzyMatch(needle: string, haystack: string): FuzzyMatch {
	const query = needle.trim().toLowerCase();
	if (query.length === 0) return { score: 1, positions: [] };
	if (haystack.length === 0) return NO_MATCH;

	const target = haystack.toLowerCase();

	// Exact and prefix matches are not really fuzzy matches and should never be
	// beaten by a scattered one, so they are scored out of reach.
	if (target === query) {
		return { score: 1_000, positions: range(0, query.length) };
	}
	if (target.startsWith(query)) {
		return { score: 900, positions: range(0, query.length) };
	}

	// A contiguous run anywhere, preferring one that starts a word.
	const at = target.indexOf(query);
	if (at >= 0) {
		return {
			score: (isBoundary(haystack, at) ? 700 : 500) - Math.min(at, 40),
			positions: range(at, query.length)
		};
	}

	/*
	 * Initials, which is how people actually drive a palette.
	 *
	 * "bb" means Beat Board and "os" means Open Statistics. Scored above a
	 * contiguous run buried mid-word, because somebody typing two letters into a
	 * command palette is far more likely to be abbreviating a name than to be
	 * aiming at the middle of one.
	 */
	const initials = initialsOf(haystack);
	if (initials.letters.startsWith(query)) {
		return { score: 800, positions: initials.positions.slice(0, query.length) };
	}

	// Scattered: every needle character in order, rewarded for landing on word
	// boundaries and penalised for how far apart the letters end up.
	const positions: number[] = [];
	let cursor = 0;
	let boundaryHits = 0;
	for (const character of query) {
		const found = target.indexOf(character, cursor);
		if (found === -1) return NO_MATCH;
		if (isBoundary(haystack, found)) boundaryHits += 1;
		positions.push(found);
		cursor = found + 1;
	}

	const span = positions[positions.length - 1] - positions[0] + 1;
	const density = query.length / span;
	const score = Math.round(120 * density + 40 * boundaryHits - positions[0] * 0.5);
	return { score: Math.max(1, score), positions };
}

/** The first letter of each word, with where each one sits. */
function initialsOf(haystack: string): { letters: string; positions: number[] } {
	let letters = '';
	const positions: number[] = [];
	for (let index = 0; index < haystack.length; index += 1) {
		if (!/[\p{L}\p{N}]/u.test(haystack[index])) continue;
		if (!isBoundary(haystack, index)) continue;
		letters += haystack[index].toLowerCase();
		positions.push(index);
	}
	return { letters, positions };
}

function range(start: number, length: number): number[] {
	return Array.from({ length }, (_, index) => start + index);
}

export interface Ranked<T> {
	item: T;
	match: FuzzyMatch;
}

/**
 * Rank a list, dropping everything that does not match.
 *
 * `keyOf` may return several strings; the best one wins. That is what lets a
 * scene be found by its heading or its number, and a command by its title or
 * the group it lives in, without the caller building composite strings.
 */
export function rank<T>(
	needle: string,
	items: readonly T[],
	keyOf: (item: T) => string | readonly string[],
	limit = 40
): Ranked<T>[] {
	const ranked: Ranked<T>[] = [];
	for (const item of items) {
		const keys = keyOf(item);
		const candidates = typeof keys === 'string' ? [keys] : keys;
		let best: FuzzyMatch = NO_MATCH;
		for (const candidate of candidates) {
			const match = fuzzyMatch(needle, candidate);
			if (match.score > best.score) best = match;
		}
		if (best.score > 0) ranked.push({ item, match: best });
	}
	ranked.sort((a, b) => b.match.score - a.match.score);
	return ranked.slice(0, limit);
}
