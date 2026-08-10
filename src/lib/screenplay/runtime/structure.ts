// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

/**
 * The time a film spends being a film rather than a scene.
 *
 * Cuts, establishing shots, dissolves, the beat where an audience works out that
 * it is now three years earlier. None of it is in the dialogue or the action, all
 * of it is on the screen, and a script of ninety short scenes spends far more of
 * itself here than a script of thirty long ones. This is the component that a
 * page count cannot see at all.
 */

import { parseSceneHeading } from '../scene-heading';
import type { RuntimeConfig } from './config';

export type SequenceKind = 'none' | 'montage' | 'fast-cut' | 'intercut';

export interface SceneShape {
	interiorExterior: string | null;
	location: string | null;
	timeOfDay: string | null;
	sequence: SequenceKind;
	temporalShift: boolean;
}

export interface SceneOverheadInput {
	shape: SceneShape;
	previous: SceneShape | null;
	firstVisit: boolean;
	overheadScale: number;
}

const MONTAGE_PATTERN = /\b(?:montage|series of shots|series of images)\b/iu;
const FAST_CUT_PATTERN = /\b(?:flash cuts?|fast cuts?|quick cuts?|rapid cuts?)\b/iu;
const INTERCUT_PATTERN = /\bintercut\b/iu;
const TEMPORAL_PATTERN =
	/\b(?:flash ?back|flash ?forward|dream|memory|years? (?:earlier|later)|months? (?:earlier|later)|weeks? (?:earlier|later)|days? (?:earlier|later)|moments later|later that|the next (?:day|morning|night))\b/iu;

/** Read a scene heading for everything that costs time to establish. */
export function readSceneShape(heading: string | null): SceneShape {
	if (!heading) {
		return {
			interiorExterior: null,
			location: null,
			timeOfDay: null,
			sequence: 'none',
			temporalShift: false
		};
	}
	const parsed = parseSceneHeading(heading);
	let sequence: SequenceKind = 'none';
	if (FAST_CUT_PATTERN.test(heading)) sequence = 'fast-cut';
	else if (INTERCUT_PATTERN.test(heading)) sequence = 'intercut';
	else if (MONTAGE_PATTERN.test(heading)) sequence = 'montage';
	return {
		interiorExterior: parsed.interiorExterior ?? null,
		location: parsed.location ?? null,
		timeOfDay: parsed.timeOfDay ?? null,
		sequence,
		temporalShift: TEMPORAL_PATTERN.test(heading)
	};
}

/** How much of its natural length a sequence actually plays. */
export function sequenceCompression(kind: SequenceKind, config: RuntimeConfig): number {
	switch (kind) {
		case 'montage':
			return config.structure.montageCompression;
		case 'fast-cut':
			return config.structure.fastCutCompression;
		case 'intercut':
			return config.structure.intercutCompression;
		default:
			return 1;
	}
}

/**
 * The cost of arriving at a scene.
 *
 * Every cut buys a moment before anything happens in it. What that moment costs
 * depends on how much has changed: a new exterior location at a different time
 * of day has to be established, while a cut back to the room we were just in
 * costs almost nothing.
 */
export function sceneOverheadSeconds(input: SceneOverheadInput, config: RuntimeConfig): number {
	const weights = config.structure;
	const { shape, previous, firstVisit } = input;
	let seconds = weights.sceneEstablishSeconds;
	if (shape.interiorExterior?.startsWith('EXT')) seconds += weights.exteriorEstablishBonus;
	if (firstVisit) seconds += weights.newLocationBonus;
	if (shape.temporalShift) seconds += weights.temporalShiftBonus;
	if (previous) {
		if (shape.timeOfDay && previous.timeOfDay && shape.timeOfDay !== previous.timeOfDay) {
			seconds += weights.timeChangeBonus;
		}
		if (
			shape.interiorExterior &&
			previous.interiorExterior &&
			shape.interiorExterior !== previous.interiorExterior
		) {
			seconds += weights.interiorExteriorChangeBonus;
		}
	}
	return seconds * input.overheadScale;
}

const FADE_PATTERN = /\bfade\b/iu;
const DISSOLVE_PATTERN = /\bdissolve\b/iu;

/** A marked transition is a held beat, and not all of them are held equally. */
export function transitionSeconds(text: string, config: RuntimeConfig): number {
	if (FADE_PATTERN.test(text)) return config.structure.fadeSeconds;
	if (DISSOLVE_PATTERN.test(text)) return config.structure.dissolveSeconds;
	return config.structure.transitionSeconds;
}
