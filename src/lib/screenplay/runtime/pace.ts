// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

/** How the film plays against its page count. */
export type RuntimeTempo =
	'very-fast' | 'fast' | 'balanced' | 'measured' | 'slow-burn' | 'meditative';

/** The tempo, or the kind of material carrying the film when that is decisive. */
export type RuntimePace = RuntimeTempo | 'dialogue-heavy' | 'action-heavy' | 'visual-heavy';

export interface PaceInput {
	ratioToPageRule: number;
	averageSceneSeconds: number;
	dialogueShare: number;
	actionShare: number;
	descriptiveShare: number;
}

export interface PaceReading {
	pace: RuntimePace;
	tempo: RuntimeTempo;
	copy: string;
}

export const RUNTIME_PACE_COPY: Record<RuntimePace, string> = {
	'very-fast': 'Cuts hard and often. Plays well under its page count.',
	fast: 'Plays faster than its page count. Quick scenes, quick exits.',
	balanced: 'Plays close to its page count. Action and dialogue evenly weighted.',
	measured: 'Plays longer than its page count. Room to breathe between beats.',
	'slow-burn': 'Holds its scenes. Long stretches with little cutting.',
	meditative: 'Very long scenes and very little cutting. Time is the subject.',
	'dialogue-heavy': 'Carried by talk. Runtime follows the speaking, not the page.',
	'action-heavy': 'Carried by what happens. Dense with distinct physical beats.',
	'visual-heavy': 'Carried by what is seen. Description-led with little speech.'
};

/**
 * Classify the script's pace.
 *
 * Emphasis wins over tempo when it is decisive, because "dialogue-heavy" tells a
 * writer something they can act on and "balanced" does not. The thresholds are
 * high enough that a script has to be genuinely lopsided to earn one.
 */
export function readPace(input: PaceInput): PaceReading {
	const tempo = tempoFor(input);
	let pace: RuntimePace = tempo;
	if (input.dialogueShare >= 0.62) pace = 'dialogue-heavy';
	else if (input.actionShare >= 0.6 && input.descriptiveShare < 0.4) pace = 'action-heavy';
	else if (input.actionShare >= 0.55 && input.descriptiveShare >= 0.5) pace = 'visual-heavy';
	return { pace, tempo, copy: RUNTIME_PACE_COPY[pace] };
}

function tempoFor(input: PaceInput): RuntimeTempo {
	const { ratioToPageRule, averageSceneSeconds } = input;
	if (averageSceneSeconds >= 240) return 'meditative';
	if (averageSceneSeconds >= 150 && ratioToPageRule > 1.05) return 'slow-burn';
	if (ratioToPageRule < 0.78) return 'very-fast';
	if (ratioToPageRule < 0.92) return 'fast';
	if (ratioToPageRule > 1.25) return 'slow-burn';
	if (ratioToPageRule > 1.08) return 'measured';
	return 'balanced';
}
