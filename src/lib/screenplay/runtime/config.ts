// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Values recovered verbatim from the SSR bundle. TypeScript types were erased by
// compilation and have been re-derived from how the values are consumed.

import type { BeatClass } from './text';

export const GENRES = [
	'drama',
	'thriller',
	'comedy',
	'action',
	'crime',
	'sci-fi',
	'fantasy',
	'animation',
	'romance',
	'horror',
	'mystery'
] as const;

export type Genre = (typeof GENRES)[number];

export interface DialogueWeights {
	wordsPerMinute: number;
	speechOverheadSeconds: number;
	rapidExchangeOverheadFactor: number;
	rapidExchangeRateFactor: number;
	monologueWords: number;
	rapidExchangeWords: number;
	monologueRateFactor: number;
	parentheticalSeconds: number;
	ellipsisSeconds: number;
	interruptionRateFactor: number;
	questionSeconds: number;
	exclamationRateFactor: number;
	offCameraOverheadFactor: number;
	sentencePauseSeconds: number;
	/**
	 * The spoken share a script is expected to have.
	 *
	 * Scripts above it are read as written to be spoken quickly. Below it nothing
	 * happens, which is why the density term is one-sided.
	 */
	referenceSpokenShare: number;
	densityRateFactor: number;
	maximumDensityRate: number;
}

export interface ActionWeights {
	beat: Record<BeatClass, number>;
	descriptiveSentenceSeconds: number;
	paragraphSecondsPerWordCap: number;
	denseBeatDensity: number;
	denseParagraphCapBonus: number;
	minimumParagraphSeconds: number;
	subsequentBeatFactor: number;
}

export interface StructureWeights {
	sceneEstablishSeconds: number;
	exteriorEstablishBonus: number;
	newLocationBonus: number;
	timeChangeBonus: number;
	interiorExteriorChangeBonus: number;
	transitionSeconds: number;
	dissolveSeconds: number;
	fadeSeconds: number;
	shotSeconds: number;
	temporalShiftBonus: number;
	montageCompression: number;
	fastCutCompression: number;
	intercutCompression: number;
	sparseSceneHold: number;
	sparseSceneTalkShare: number;
	sparseSceneDenseParagraphWords: number;
	minimumSceneSeconds: number;
}

export interface GenreProfile {
	dialogueRate: number;
	actionScale: number;
	sceneOverheadScale: number;
}

export interface ConfidenceWeights {
	fullConfidencePages: number;
	fullConfidenceScenes: number;
	shortSceneSeconds: number;
	longSceneSeconds: number;
	hugeSpeechWords: number;
	irregularShareCeiling: number;
	floor: number;
	ceiling: number;
	spreadAtZeroConfidence: number;
	spreadAtFullConfidence: number;
}

export interface RuntimeConfig {
	dialogue: DialogueWeights;
	action: ActionWeights;
	structure: StructureWeights;
	genre: Record<Genre, GenreProfile>;
	/** One scalar correcting systematic bias, applied after summation. */
	calibrationScale: number;
	confidence: ConfidenceWeights;
}

export const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {
	dialogue: {
		wordsPerMinute: 175,
		speechOverheadSeconds: 0.45,
		rapidExchangeOverheadFactor: 0.55,
		rapidExchangeRateFactor: 1.22,
		monologueWords: 45,
		rapidExchangeWords: 8,
		monologueRateFactor: 0.92,
		parentheticalSeconds: 0.6,
		ellipsisSeconds: 0.5,
		interruptionRateFactor: 0.78,
		questionSeconds: 0.25,
		exclamationRateFactor: 1.08,
		offCameraOverheadFactor: 0.5,
		sentencePauseSeconds: 0.18,
		referenceSpokenShare: 0.52,
		densityRateFactor: 1.3,
		maximumDensityRate: 1.6
	},
	action: {
		beat: {
			instant: 0.8,
			brief: 1.6,
			sustained: 3,
			extended: 5.5
		},
		descriptiveSentenceSeconds: 1.6,
		paragraphSecondsPerWordCap: 0.22,
		denseBeatDensity: 0.25,
		denseParagraphCapBonus: 1,
		minimumParagraphSeconds: 0.8,
		subsequentBeatFactor: 0.72
	},
	structure: {
		sceneEstablishSeconds: 1.4,
		exteriorEstablishBonus: 0.8,
		newLocationBonus: 0.7,
		timeChangeBonus: 0.5,
		interiorExteriorChangeBonus: 0.4,
		transitionSeconds: 1.2,
		dissolveSeconds: 1.8,
		fadeSeconds: 2.2,
		shotSeconds: 1.6,
		temporalShiftBonus: 1.5,
		montageCompression: 0.55,
		fastCutCompression: 0.38,
		intercutCompression: 0.92,
		sparseSceneHold: 3.4,
		sparseSceneTalkShare: 0.4,
		sparseSceneDenseParagraphWords: 28,
		minimumSceneSeconds: 8
	},
	genre: {
		drama: { dialogueRate: 0.95, actionScale: 1.18, sceneOverheadScale: 1.18 },
		thriller: { dialogueRate: 1, actionScale: 1, sceneOverheadScale: 0.95 },
		comedy: { dialogueRate: 1.1, actionScale: 0.95, sceneOverheadScale: 0.9 },
		action: { dialogueRate: 1.05, actionScale: 0.99, sceneOverheadScale: 0.81 },
		crime: { dialogueRate: 0.97, actionScale: 1, sceneOverheadScale: 1 },
		'sci-fi': { dialogueRate: 0.98, actionScale: 1.1, sceneOverheadScale: 1.05 },
		fantasy: { dialogueRate: 0.97, actionScale: 1.1, sceneOverheadScale: 1.1 },
		animation: { dialogueRate: 1.08, actionScale: 0.9, sceneOverheadScale: 0.85 },
		romance: { dialogueRate: 0.95, actionScale: 0.95, sceneOverheadScale: 1.05 },
		horror: { dialogueRate: 0.95, actionScale: 1.15, sceneOverheadScale: 1.15 },
		mystery: { dialogueRate: 0.96, actionScale: 1, sceneOverheadScale: 1.05 }
	},
	calibrationScale: 0.958,
	confidence: {
		fullConfidencePages: 90,
		fullConfidenceScenes: 25,
		shortSceneSeconds: 10,
		longSceneSeconds: 300,
		hugeSpeechWords: 220,
		irregularShareCeiling: 0.3,
		floor: 0.3,
		ceiling: 0.95,
		spreadAtZeroConfidence: 0.3,
		spreadAtFullConfidence: 0.04
	}
};
