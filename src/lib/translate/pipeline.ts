/**
 * The pipeline, assembled.
 *
 * One function that turns a screenplay and a provider into a running job, so
 * the dialog does not have to know the order the pieces go in. The order is the
 * substance of the feature and it is this:
 *
 *   structure -> semantic extraction -> voice and terminology -> contextual
 *   translation -> memory -> reassembly -> validation -> new project
 *
 * Not: text -> translator -> strings.
 */

import type { ScriptDocument } from '$lib/screenplay';
import { buildDocumentContext, buildRequest } from './context';
import { TranslationJob, type JobProgress, type TranslationCheckpoint } from './job';
import type { TranslationProvider, TranslationJobSettings } from './provider';
import type { RegisterReading } from './register';
import {
	extractSegments,
	sceneCount,
	sceneIndexByKey,
	segmentKey,
	type ExtractOptions,
	type TranslationSegment
} from './segments';
import { collectGlossary, Glossary } from './terminology';
import { buildVoiceProfiles } from './voice';
import { collectCharacterNames } from '$lib/screenplay/characters';

export interface PreparedTranslation {
	segments: readonly TranslationSegment[];
	job: TranslationJob;
	glossary: Glossary;
	/** Register readings keyed by segment, for review and for context. */
	readings: ReadonlyMap<string, RegisterReading>;
	sceneCount: number;
}

export interface PrepareOptions extends ExtractOptions {
	document: ScriptDocument;
	provider: TranslationProvider;
	settings: TranslationJobSettings;
	onProgress?: (progress: JobProgress) => void;
	checkpoint?: TranslationCheckpoint | null;
}

/**
 * Build everything a run needs, without starting it.
 *
 * Separated from running so the dialog can show the writer what is about to
 * happen - how many passages, how many the provider is likely to flatten, where
 * the text is going - before anything is translated or sent.
 */
export function prepareTranslation(options: PrepareOptions): PreparedTranslation {
	const { document, provider, settings, onProgress, checkpoint } = options;

	const segments = extractSegments(document, {
		translateCharacterNames: options.translateCharacterNames,
		translateTitlePage: options.translateTitlePage
	});

	const context = buildDocumentContext(document);
	const voices = buildVoiceProfiles(document);
	// Character names are excluded from the glossary when they are staying in the
	// source language: pinning a rendering for a term that is never translated
	// would be enforcing a decision nobody made.
	const glossary = new Glossary(
		collectGlossary(document, {
			characterNames: options.translateCharacterNames
				? []
				: collectCharacterNames(document.elements)
		})
	);

	const readings = new Map<string, RegisterReading>();
	for (const segment of segments) {
		const reading = context.registerByElement.get(segment.elementId);
		if (reading) readings.set(segmentKey(segment), reading);
	}

	const job = new TranslationJob({
		segments,
		provider,
		settings,
		glossary,
		toRequest: (segment) => buildRequest(segment, { document, context, voices, glossary }),
		readings,
		sceneCount: sceneCount(document),
		sceneIndexByKey: sceneIndexByKey(document, segments),
		onProgress,
		checkpoint
	});

	return { segments, job, glossary, readings, sceneCount: sceneCount(document) };
}

/**
 * How many passages this provider is unlikely to do justice to.
 *
 * Shown before the run, not after. A writer choosing between a private
 * translator and a better one deserves the number in advance.
 */
export function riskyPassageCount(
	readings: ReadonlyMap<string, RegisterReading>,
	provider: TranslationProvider
): number {
	if (provider.capabilities.context) return 0;
	let count = 0;
	for (const reading of readings.values()) if (reading.risk >= 0.6) count += 1;
	return count;
}
