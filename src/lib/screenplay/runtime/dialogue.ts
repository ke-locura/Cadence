// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

import type { RuntimeConfig } from './config';
import { readSpeech } from './text';

export interface SpeechContext {
	offCamera: boolean;
	rapidExchange: boolean;
	rateScale: number;
}

export interface SpeechTiming {
	seconds: number;
	words: number;
	monologue: boolean;
	interrupted: boolean;
}

/**
 * Time one speech.
 *
 * The rate moves with what the line is: a monologue is slower because an actor
 * takes the time, an exclamation is faster because it is thrown away, and an
 * interrupted line is faster still because the words after the dash never
 * happen. On top of the words sit the pauses that are written but not spoken -
 * the breath at a full stop, the beat after a question, the trailing off of an
 * ellipsis - and then the overhead of the speech existing at all.
 */
export function timeSpeech(
	text: string,
	context: SpeechContext,
	config: RuntimeConfig
): SpeechTiming {
	const weights = config.dialogue;
	const shape = readSpeech(text);
	if (shape.words === 0) return { seconds: 0, words: 0, monologue: false, interrupted: false };

	const monologue = shape.words >= weights.monologueWords;
	let rate = weights.wordsPerMinute * context.rateScale;
	if (monologue) rate *= weights.monologueRateFactor;
	if (shape.exclamations > 0) rate *= weights.exclamationRateFactor;
	if (shape.interrupted) rate *= 1 / weights.interruptionRateFactor;
	if (context.rapidExchange) rate *= weights.rapidExchangeRateFactor;

	let seconds = (shape.words / Math.max(1, rate)) * 60;
	seconds += (shape.sentences - 1) * weights.sentencePauseSeconds;
	seconds += shape.questions * weights.questionSeconds;
	if (shape.trailsOff) seconds += weights.ellipsisSeconds;

	let overhead = weights.speechOverheadSeconds;
	if (context.rapidExchange) overhead *= weights.rapidExchangeOverheadFactor;
	if (context.offCamera) overhead *= weights.offCameraOverheadFactor;

	return {
		seconds: seconds + overhead,
		words: shape.words,
		monologue,
		interrupted: shape.interrupted
	};
}

/**
 * Which speeches in a scene belong to a rapid exchange.
 *
 * A short line on its own is just a short line. Three or more in a row is a
 * rhythm, and rhythm is what removes the pause between them, so the test is on
 * the run rather than on the line.
 */
export function markRapidExchanges(speechWordCounts: number[], config: RuntimeConfig): boolean[] {
	const threshold = config.dialogue.rapidExchangeWords;
	const marks = speechWordCounts.map(() => false);
	let runStart = 0;
	for (let index = 0; index <= speechWordCounts.length; index += 1) {
		if (index < speechWordCounts.length && speechWordCounts[index] <= threshold) continue;
		if (index - runStart >= 3) {
			for (let mark = runStart; mark < index; mark += 1) marks[mark] = true;
		}
		runStart = index + 1;
	}
	return marks;
}
