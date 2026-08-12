/**
 * Proving the translated screenplay is still the same screenplay.
 *
 * `applySegments` rebuilds the document element by element and parses the
 * result, so a structurally invalid document cannot get through. This is the
 * layer above that: the schema will not notice if a scene quietly lost its
 * heading, if two elements ended up sharing an id, or if the original object was
 * mutated on the way past. Those are the failures that would reach a writer as
 * "my script is missing a scene", so they are checked explicitly and the copy is
 * not created when a check fails.
 *
 * Every check is a comparison against the source. None of them inspect the
 * translated *language*, which Cadence has no way to judge - they establish that
 * whatever the words now say, the screenplay is intact.
 */

import type { ScriptDocument } from '$lib/screenplay';

export interface StructuralIssue {
	code:
		| 'element-count'
		| 'element-order'
		| 'element-kind'
		| 'scene-count'
		| 'scene-order'
		| 'duplicate-id'
		| 'lost-text'
		| 'object-object'
		| 'source-mutated';
	message: string;
}

export interface ValidationReport {
	ok: boolean;
	issues: readonly StructuralIssue[];
	/** Counts, for the completion message. */
	elements: number;
	scenes: number;
	translated: number;
}

function sceneIdsOf(document: ScriptDocument): string[] {
	return document.elements
		.filter((element) => element.type === 'scene_heading')
		.map((element) => element.sceneId ?? element.id);
}

/**
 * The string a JavaScript object turns into when it is put where text belongs.
 *
 * Checked for literally. It is the single most recognisable symptom of a
 * pipeline that lost track of what it was holding, and it must never reach a
 * page.
 */
const OBJECT_OBJECT = '[object Object]';

export interface ValidateOptions {
	/**
	 * A structural fingerprint of the source, taken *before* translation.
	 *
	 * Compared afterwards to prove the original was not mutated in passing.
	 * Taken as a value rather than by holding the object, so it stays true even
	 * if the caller reuses the same reference.
	 */
	sourceFingerprint?: string;
}

/** A cheap, order-sensitive fingerprint of a document's structure and text. */
export function fingerprint(document: ScriptDocument): string {
	return document.elements
		.map((element) => `${element.id}:${element.type}:${element.text.length}`)
		.join('|');
}

/**
 * Compare a translated document against the one it came from.
 *
 * The order of the checks is the order they matter in: a missing element is a
 * worse fact than a reordered one, and both are worse than a term that did not
 * survive.
 */
export function validateTranslation(
	source: ScriptDocument,
	translated: ScriptDocument,
	options: ValidateOptions = {}
): ValidationReport {
	const issues: StructuralIssue[] = [];

	if (source.elements.length !== translated.elements.length) {
		issues.push({
			code: 'element-count',
			message: `The translation has ${translated.elements.length} blocks; the screenplay has ${source.elements.length}.`
		});
	}

	const limit = Math.min(source.elements.length, translated.elements.length);
	for (let index = 0; index < limit; index += 1) {
		const before = source.elements[index];
		const after = translated.elements[index];
		if (before.id !== after.id) {
			issues.push({
				code: 'element-order',
				message: `Block ${index + 1} is not the block that was there before translation.`
			});
			break;
		}
		if (before.type !== after.type) {
			issues.push({
				code: 'element-kind',
				message: `Block ${index + 1} changed from ${before.type} to ${after.type}.`
			});
			break;
		}
	}

	const seen = new Set<string>();
	for (const element of translated.elements) {
		if (seen.has(element.id)) {
			issues.push({
				code: 'duplicate-id',
				message: 'The translation contains the same block twice.'
			});
			break;
		}
		seen.add(element.id);
	}

	const sourceScenes = sceneIdsOf(source);
	const translatedScenes = sceneIdsOf(translated);
	if (sourceScenes.length !== translatedScenes.length) {
		issues.push({
			code: 'scene-count',
			message: `The translation has ${translatedScenes.length} scenes; the screenplay has ${sourceScenes.length}.`
		});
	} else if (sourceScenes.some((id, index) => id !== translatedScenes[index])) {
		issues.push({ code: 'scene-order', message: 'The translation reorders the scenes.' });
	}

	// A block that had words and now has none lost them somewhere. An untranslated
	// block keeps its source text, which is fine; an emptied one is not.
	for (let index = 0; index < limit; index += 1) {
		const before = source.elements[index];
		const after = translated.elements[index];
		if (before.text.trim().length > 0 && after.text.trim().length === 0) {
			issues.push({
				code: 'lost-text',
				message: `Block ${index + 1} lost its text in translation.`
			});
			break;
		}
	}

	for (const element of translated.elements) {
		if (element.text.includes(OBJECT_OBJECT)) {
			issues.push({
				code: 'object-object',
				message: 'A block contains an object where text should be.'
			});
			break;
		}
	}

	if (options.sourceFingerprint && options.sourceFingerprint !== fingerprint(source)) {
		issues.push({
			code: 'source-mutated',
			message: 'The original screenplay was modified during translation.'
		});
	}

	let translatedCount = 0;
	for (let index = 0; index < limit; index += 1) {
		if (source.elements[index].text !== translated.elements[index].text) translatedCount += 1;
	}

	return {
		ok: issues.length === 0,
		issues,
		elements: translated.elements.length,
		scenes: translatedScenes.length,
		translated: translatedCount
	};
}
