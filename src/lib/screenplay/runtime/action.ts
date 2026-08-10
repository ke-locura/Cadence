// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

import type { RuntimeConfig } from './config';
import { splitSentences, timeSentence } from './text';

export interface ActionTiming {
	seconds: number;
	beats: number;
	descriptiveSentences: number;
	words: number;
}

/**
 * Time one paragraph of action.
 *
 * Beats after the first in a sentence are compressed: actions written in a
 * series ("crosses, reloads, kicks") are performed as one continuous movement,
 * not as separate events with pauses between them.
 */
export function timeAction(text: string, config: RuntimeConfig): ActionTiming {
	const weights = config.action;
	const sentences = splitSentences(text);
	const words = text.split(/\s+/).filter((word) => word.length > 0).length;
	if (words === 0) return { seconds: 0, beats: 0, descriptiveSentences: 0, words: 0 };

	let seconds = 0;
	let beats = 0;
	let descriptiveSentences = 0;
	let longestBeat = 0;
	for (const sentence of sentences) {
		const timing = timeSentence(sentence);
		if (timing.descriptive) {
			seconds += weights.descriptiveSentenceSeconds;
			descriptiveSentences += 1;
			continue;
		}
		timing.beats.forEach((beat, index) => {
			const base = weights.beat[beat];
			longestBeat = Math.max(longestBeat, base);
			seconds += index === 0 ? base : base * weights.subsequentBeatFactor;
		});
		beats += timing.beats.length;
	}

	const beatDensity = words === 0 ? 0 : beats / words;
	const allowance =
		weights.paragraphSecondsPerWordCap *
		(1 + Math.min(1, beatDensity / weights.denseBeatDensity) * weights.denseParagraphCapBonus);
	const ceiling = Math.max(words * allowance, longestBeat);
	return {
		seconds: Math.max(weights.minimumParagraphSeconds, Math.min(seconds, ceiling)),
		beats,
		descriptiveSentences,
		words
	};
}
