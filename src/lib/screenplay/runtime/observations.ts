// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

/**
 * What the estimate says about the screenplay, in sentences.
 *
 * Every observation is a restatement of a number the engine already produced.
 * Nothing here measures anything, and nothing here has an opinion: "the second
 * act carries 61% of the running time" is a fact a writer can check against the
 * chart beside it, whereas "your second act is too long" is a note from software
 * that has not read the script.
 *
 * Kept in the runtime module rather than in the panel because these are rules,
 * not markup - they need testing, and a component is the one place a rule cannot
 * be tested without a browser.
 */

import {
	formatScreenTime,
	type ActTiming,
	type RuntimeEstimate,
	type SceneTiming
} from './estimate';

export type RuntimeObservationKind = 'structure' | 'pacing' | 'evidence';

export interface RuntimeObservation {
	id: string;
	kind: RuntimeObservationKind;
	text: string;
}

/**
 * Thresholds, named.
 *
 * Set so that an ordinary feature produces two or three observations rather
 * than ten. A panel that always has something to say about everything is a
 * panel a writer stops reading.
 */
const THRESHOLDS = {
	/** Share of runtime in one act before its weight is worth stating. */
	dominantActShare: 0.55,
	/** Distance from the page rule, either way, worth stating. */
	pageRuleDrift: 0.08,
	/** A scene this many times the average is worth pointing at. */
	longSceneMultiple: 3,
	/** Share of runtime spent on one kind of material before it is the film. */
	dominantMaterialShare: 0.65,
	/** Confidence below which the estimate's own uncertainty is the story. */
	lowConfidence: 0.55,
	/** Share of scenes that are montage before compression is worth stating. */
	montageShare: 0.08,
	/** Scenes per minute above which the film is cutting unusually hard. */
	fastCutting: 0.9
};

function percent(share: number): string {
	return `${Math.round(share * 100)}%`;
}

function sceneName(scene: SceneTiming): string {
	const heading = scene.heading.trim();
	return heading.length > 48 ? `${heading.slice(0, 47).trimEnd()}…` : heading;
}

function dominantAct(acts: ActTiming[]): ActTiming | null {
	if (acts.length < 2) return null;
	const heaviest = [...acts].sort((a, b) => b.share - a.share)[0];
	return heaviest.share >= THRESHOLDS.dominantActShare ? heaviest : null;
}

/**
 * Read the estimate back as observations.
 *
 * Ordered most structural first, because a writer scanning this wants the shape
 * of their film before its rate of cutting. Returns an empty list for a script
 * with nothing in it, which is the honest answer rather than a placeholder.
 */
export function readRuntimeObservations(estimate: RuntimeEstimate): RuntimeObservation[] {
	if (estimate.totalSeconds <= 0 || estimate.sceneCount === 0) return [];
	const found: RuntimeObservation[] = [];

	const heaviest = dominantAct(estimate.acts);
	if (heaviest) {
		found.push({
			id: 'dominant-act',
			kind: 'structure',
			text: estimate.actsAreExplicit
				? `${heaviest.label} carries ${percent(heaviest.share)} of the running time.`
				: `By the conventional act shape, ${percent(heaviest.share)} of the running time falls in ${heaviest.label.toLowerCase()}.`
		});
	}

	const drift = estimate.ratioToPageRule - 1;
	if (estimate.pages > 0 && Math.abs(drift) >= THRESHOLDS.pageRuleDrift) {
		const gap = Math.abs(estimate.totalSeconds - estimate.pageRuleMinutes * 60);
		found.push({
			id: 'page-rule',
			kind: 'pacing',
			text:
				drift > 0
					? `Plays about ${formatScreenTime(gap)} longer than its ${estimate.pages} pages would suggest.`
					: `Plays about ${formatScreenTime(gap)} shorter than its ${estimate.pages} pages would suggest.`
		});
	}

	const dialogueShare =
		estimate.totalSeconds === 0 ? 0 : estimate.dialogueSeconds / estimate.totalSeconds;
	const actionShare =
		estimate.totalSeconds === 0 ? 0 : estimate.actionSeconds / estimate.totalSeconds;
	if (dialogueShare >= THRESHOLDS.dominantMaterialShare) {
		found.push({
			id: 'dialogue-led',
			kind: 'pacing',
			text: `${percent(dialogueShare)} of the running time is people speaking.`
		});
	} else if (actionShare >= THRESHOLDS.dominantMaterialShare) {
		found.push({
			id: 'action-led',
			kind: 'pacing',
			text: `${percent(actionShare)} of the running time is what happens rather than what is said.`
		});
	}

	const longest = estimate.longestScene;
	if (
		longest &&
		estimate.averageSceneSeconds > 0 &&
		longest.seconds >= estimate.averageSceneSeconds * THRESHOLDS.longSceneMultiple
	) {
		found.push({
			id: 'longest-scene',
			kind: 'structure',
			text: `The longest scene, ${sceneName(longest)}, runs ${formatScreenTime(longest.seconds)} against an average of ${formatScreenTime(estimate.averageSceneSeconds)}.`
		});
	}

	if (
		estimate.montageScenes > 0 &&
		estimate.montageScenes / estimate.sceneCount >= THRESHOLDS.montageShare
	) {
		found.push({
			id: 'montage',
			kind: 'structure',
			text: `${estimate.montageScenes} of ${estimate.sceneCount} scenes are sequences, and play compressed.`
		});
	}

	if (estimate.silentScenes > 0) {
		found.push({
			id: 'held-images',
			kind: 'pacing',
			text: `${estimate.silentScenes} ${estimate.silentScenes === 1 ? 'scene plays' : 'scenes play'} without dialogue, and hold longer than their word count.`
		});
	}

	if (estimate.scenesPerMinute >= THRESHOLDS.fastCutting) {
		found.push({
			id: 'cutting-rate',
			kind: 'pacing',
			text: `Cuts to a new scene about every ${Math.round(60 / estimate.scenesPerMinute)} seconds.`
		});
	}

	if (estimate.confidence < THRESHOLDS.lowConfidence) {
		found.push({
			id: 'low-confidence',
			kind: 'evidence',
			text: `The screenplay gives the estimate little to work from, so the range is wide: ${estimate.rangeMinutes.low} to ${estimate.rangeMinutes.high} minutes.`
		});
	}

	return found;
}
