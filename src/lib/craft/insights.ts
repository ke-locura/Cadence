// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

import type { RuntimeEstimate } from '$lib/screenplay/runtime/estimate';

/** One comparable reading of a screenplay, taken at a point in time. */
export interface RuntimeSample {
	at: string;
	pages: number;
	scenes: number;
	dialogueSeconds: number;
	actionSeconds: number;
	minutes: number;
	confidence: number;
	averageSceneSeconds: number;
}

export interface CraftInsight {
	id: string;
	text: string;
}

/** Take a comparable reading from an estimate Cadence has already made. */
export function sampleFromEstimate(estimate: RuntimeEstimate, at: string): RuntimeSample {
	return {
		at,
		pages: estimate.pages,
		scenes: estimate.sceneCount,
		dialogueSeconds: estimate.dialogueSeconds,
		actionSeconds: estimate.actionSeconds,
		minutes: estimate.minutes,
		confidence: estimate.confidence,
		averageSceneSeconds: estimate.averageSceneSeconds
	};
}

/**
 * How much a measure has to move before it is worth mentioning.
 *
 * Set high on purpose. An insight that fires on a three per cent drift is noise
 * with a sentence wrapped around it, and a panel that always has something to
 * say is a panel nobody reads twice.
 */
const THRESHOLDS = {
	/** Change in the dialogue share of screen time. */
	balance: 0.06,
	/** Change in average scene length. */
	sceneLength: 0.12,
	/** Change in action's share of screen time. */
	actionPacing: 0.1,
	/** Change in the runtime estimate's own confidence. */
	confidence: 0.08
};

function share(part: number, whole: number): number {
	if (whole <= 0 || !Number.isFinite(whole) || !Number.isFinite(part)) return 0;
	return Math.max(0, Math.min(1, part / whole));
}

function dialogueShare(sample: RuntimeSample): number {
	return share(sample.dialogueSeconds, sample.dialogueSeconds + sample.actionSeconds);
}

/**
 * Compare the newest reading against one a few sessions back.
 *
 * Returns nothing when there is not enough history, which is the common case and
 * the correct one: a screenplay with two readings has not developed a tendency,
 * and inventing one from two points is how a feature like this starts lying.
 */
export function deriveInsights(samples: RuntimeSample[]): CraftInsight[] {
	if (samples.length < 3) return [];
	const latest = samples[samples.length - 1];
	const earlier = samples[Math.max(0, samples.length - 3)];
	const insights: CraftInsight[] = [];

	const balanceShift = dialogueShare(latest) - dialogueShare(earlier);
	if (Math.abs(balanceShift) >= THRESHOLDS.balance) {
		insights.push({
			id: 'balance',
			text:
				balanceShift > 0
					? 'Dialogue occupies more of the running time than it did three sessions ago.'
					: 'Action occupies more of the running time than it did three sessions ago.'
		});
	}

	if (earlier.averageSceneSeconds > 0) {
		const sceneShift =
			(latest.averageSceneSeconds - earlier.averageSceneSeconds) / earlier.averageSceneSeconds;
		if (Math.abs(sceneShift) >= THRESHOLDS.sceneLength) {
			insights.push({
				id: 'scene-length',
				text:
					sceneShift < 0
						? 'Average scene length has shortened.'
						: 'Average scene length has lengthened.'
			});
		}
	}

	if (
		share(latest.actionSeconds, latest.dialogueSeconds + latest.actionSeconds) -
			share(earlier.actionSeconds, earlier.dialogueSeconds + earlier.actionSeconds) >=
		THRESHOLDS.actionPacing
	) {
		insights.push({ id: 'action-pacing', text: 'Action pacing has increased.' });
	}

	const confidenceShift = latest.confidence - earlier.confidence;
	if (Math.abs(confidenceShift) >= THRESHOLDS.confidence) {
		insights.push({
			id: 'confidence',
			text:
				confidenceShift > 0
					? 'Runtime confidence has improved.'
					: 'Runtime confidence has fallen as the screenplay has changed.'
		});
	}

	if (latest.scenes > earlier.scenes) {
		insights.push({
			id: 'scenes-added',
			text: `The screenplay has ${latest.scenes - earlier.scenes} more scenes than it did three sessions ago.`
		});
	}

	return insights;
}
