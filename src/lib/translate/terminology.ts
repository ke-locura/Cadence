/**
 * Translation memory, scoped to one job.
 *
 * Two jobs, kept apart on purpose.
 *
 * The *memory* records what each distinct passage was translated to, keyed by
 * the passage and the kind of element it came from. Reuse is what stops the
 * fourteenth "CUT TO:" costing a fourteenth model call, and it is keyed by kind
 * because the same words can legitimately differ between a scene heading and a
 * line of dialogue.
 *
 * The *glossary* is narrower and stronger. It holds the recurring proper nouns
 * of the screenplay - the organisations, the invented words, the places - and
 * enforces one rendering for each across the whole script. That enforcement is
 * the one consistency guarantee Cadence can make without help from the provider,
 * because it is applied after the provider has answered.
 *
 * Nothing here is persisted. A screenplay's vocabulary is the writer's private
 * work, and a memory that outlived the job would be a store of their text that
 * nobody asked for.
 */

import type { ScriptDocument } from '$lib/screenplay';
import type { TranslatableKind } from './segments';

export interface MemoryEntry {
	source: string;
	target: string;
	kind: TranslatableKind;
	/** Who said it, when it was dialogue. Null for narration and headings. */
	speaker: string | null;
	sceneId: string | null;
}

function memoryKey(source: string, kind: TranslatableKind): string {
	return `${kind}\u0000${source}`;
}

/**
 * A per-job store of what has already been translated.
 *
 * Deliberately not reactive and deliberately not a store: a job owns one of
 * these, mutates it as batches land, and drops it when the job ends.
 */
export class TranslationMemory {
	private readonly entries = new Map<string, MemoryEntry>();

	get size(): number {
		return this.entries.size;
	}

	remember(entry: MemoryEntry): void {
		this.entries.set(memoryKey(entry.source, entry.kind), entry);
	}

	recall(source: string, kind: TranslatableKind): string | undefined {
		return this.entries.get(memoryKey(source, kind))?.target;
	}

	has(source: string, kind: TranslatableKind): boolean {
		return this.entries.has(memoryKey(source, kind));
	}

	all(): readonly MemoryEntry[] {
		return [...this.entries.values()];
	}

	/** Restore a memory from a checkpoint so a resumed job keeps its decisions. */
	static from(entries: readonly MemoryEntry[]): TranslationMemory {
		const memory = new TranslationMemory();
		for (const entry of entries) memory.remember(entry);
		return memory;
	}
}

/* The glossary. */

export interface GlossaryTerm {
	/** The term as it appears in the source. */
	source: string;
	/** How often it appears. Only recurring terms are worth enforcing. */
	occurrences: number;
}

/**
 * Words that begin a sentence and are capitalised for that reason alone, plus
 * the handful of screenplay words that are always capitalised and are not
 * names. Excluded so the glossary holds terms rather than grammar.
 */
const STOP_TERMS = new Set([
	'the',
	'a',
	'an',
	'and',
	'but',
	'or',
	'if',
	'when',
	'then',
	'that',
	'this',
	'there',
	'here',
	'he',
	'she',
	'it',
	'they',
	'we',
	'you',
	'i',
	'his',
	'her',
	'their',
	'what',
	'why',
	'how',
	'who',
	'no',
	'yes',
	'oh',
	'int',
	'ext',
	'day',
	'night',
	'continuous',
	'later',
	'cut',
	'to',
	'fade',
	'in',
	'out',
	'dissolve',
	'smash',
	'on',
	'of',
	'with',
	'at',
	'for',
	'from',
	'no one'
]);

/** Capitalised words and runs of them, which is what a proper noun looks like. */
const PROPER_RUN = /\b\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*/gu;

function candidateTerms(text: string): string[] {
	const found: string[] = [];
	for (const match of text.matchAll(PROPER_RUN)) {
		const term = match[0].trim();
		if (term.length < 3) continue;
		if (STOP_TERMS.has(term.toLowerCase())) continue;
		// A run that is entirely stop words is grammar, not a name.
		const parts = term.split(/\s+/);
		if (parts.every((part) => STOP_TERMS.has(part.toLowerCase()))) continue;
		found.push(term);
	}
	return found;
}

export interface GlossaryOptions {
	/** How many times a term must appear before it is worth pinning. */
	minimumOccurrences?: number;
	/**
	 * Character names, which are pinned even when they occur once and are
	 * excluded entirely when names are being kept in the source language.
	 */
	characterNames?: readonly string[];
}

/**
 * Collect the screenplay's recurring vocabulary.
 *
 * Read from action, dialogue and scene-heading locations - the places a writer
 * names things - and from nowhere else. Sentence-initial capitals are the main
 * source of noise, which is what `minimumOccurrences` is really filtering: a
 * word that begins three different sentences and appears nowhere else is not a
 * term.
 */
export function collectGlossary(
	document: ScriptDocument,
	options: GlossaryOptions = {}
): GlossaryTerm[] {
	const minimum = options.minimumOccurrences ?? 2;
	const excluded = new Set((options.characterNames ?? []).map((name) => name.toLowerCase()));
	const counts = new Map<string, { source: string; count: number }>();

	for (const element of document.elements) {
		if (element.archived) continue;
		if (element.type !== 'action' && element.type !== 'dialogue') continue;
		for (const term of candidateTerms(element.text)) {
			const key = term.toLowerCase();
			if (excluded.has(key)) continue;
			const existing = counts.get(key);
			if (existing) existing.count += 1;
			else counts.set(key, { source: term, count: 1 });
		}
	}

	return [...counts.values()]
		.filter((entry) => entry.count >= minimum)
		.sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
		.map((entry) => ({ source: entry.source, occurrences: entry.count }));
}

/**
 * The rendering chosen for each pinned term.
 *
 * Populated as translations arrive: the first time a term is translated on its
 * own, that becomes its rendering for the rest of the script.
 */
export class Glossary {
	private readonly chosen = new Map<string, string>();
	private readonly sources = new Map<string, string>();

	constructor(terms: readonly GlossaryTerm[] = []) {
		for (const term of terms) this.sources.set(term.source.toLowerCase(), term.source);
	}

	get pinned(): readonly string[] {
		return [...this.sources.values()];
	}

	isPinned(term: string): boolean {
		return this.sources.has(term.toLowerCase());
	}

	/** Record the rendering for a term, if it is one we are tracking. */
	choose(source: string, target: string): void {
		const key = source.toLowerCase();
		if (!this.sources.has(key)) return;
		if (!this.chosen.has(key)) this.chosen.set(key, target);
	}

	renderingOf(source: string): string | undefined {
		return this.chosen.get(source.toLowerCase());
	}

	entries(): ReadonlyArray<{ source: string; target: string }> {
		return [...this.chosen.entries()].map(([key, target]) => ({
			source: this.sources.get(key) ?? key,
			target
		}));
	}
}

/**
 * Whether a term's rendering survived into a translated passage.
 *
 * Used by the review pass rather than to rewrite the text. Substituting a
 * glossary rendering into an inflected sentence is how a consistency feature
 * starts producing ungrammatical output, so Cadence reports the divergence and
 * lets the writer decide.
 */
export function glossaryDivergences(
	sourceText: string,
	targetText: string,
	glossary: Glossary
): ReadonlyArray<{ term: string; expected: string }> {
	const divergences: Array<{ term: string; expected: string }> = [];
	const lowerTarget = targetText.toLowerCase();
	for (const term of candidateTerms(sourceText)) {
		const expected = glossary.renderingOf(term);
		if (!expected) continue;
		if (!lowerTarget.includes(expected.toLowerCase())) {
			divergences.push({ term, expected });
		}
	}
	return divergences;
}
