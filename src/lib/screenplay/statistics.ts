import { collectCharacterUsage } from './characters';
import { isDialogue, isSceneHeading } from './guards';
import { estimatePageCount } from './pagination';
import { estimateRuntime } from './runtime';
import { countWords } from './words';
import type { ScriptDocument } from './types';

export { countWords } from './words';

export interface DocumentStatistics {
	totalWords: number;
	pages: number;
	scenes: number;
	completedScenes: number;
	dialogueCount: number;
	characterCount: number;
	actionCount: number;
	estimatedRuntimeMinutes: number;
}

/**
 * Compute the statistics that are derived purely from the canonical document.
 * Session-based figures (writing time, words added today) live with the
 * session store since they depend on time, not document content.
 */
export function computeDocumentStatistics(
	document: ScriptDocument,
	knownPageCount?: number
): DocumentStatistics {
	let totalWords = 0;
	let scenes = 0;
	let completedScenes = 0;
	let dialogueCount = 0;
	let actionCount = 0;

	for (const element of document.elements) {
		if (element.archived) continue;
		totalWords += countWords(element.text);
		if (isSceneHeading(element)) {
			scenes += 1;
			if (element.metadata.cardStatus === 'complete') completedScenes += 1;
		} else if (isDialogue(element)) dialogueCount += 1;
		else if (element.type === 'action') actionCount += 1;
	}

	const pages = knownPageCount ?? estimatePageCount(document);

	return {
		totalWords,
		pages,
		scenes,
		completedScenes,
		dialogueCount,
		characterCount: collectCharacterUsage(document).length,
		actionCount,
		// The weighted engine's number, so the status bar, the statistics panel
		// and the library card can never disagree with the runtime panel.
		estimatedRuntimeMinutes: estimateRuntime(document, pages).minutes
	};
}

/** Total word count across the document, used for session deltas. */
export function documentWordCount(document: ScriptDocument): number {
	return document.elements.reduce((total, element) => total + countWords(element.text), 0);
}
