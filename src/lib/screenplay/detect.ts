/**
 * Working out what the writer just typed.
 *
 * Screenplay format is a set of conventions a reader recognises instantly and a
 * writer should never have to operate a menu for. This module reads one line, in
 * the context of the line before it, and says what it most likely is.
 *
 * Three rules shape everything here.
 *
 * It never re-implements what the format layer already knows. `hasScenePrefix`,
 * `isTransition` and `parseCharacterCue` are the authoritative answers to their
 * own questions and are called rather than approximated.
 *
 * It reports how sure it is. A caller that is about to reformat what somebody is
 * typing needs to distinguish "this is unmistakably a scene heading" from "this
 * could be a character cue or could be action in capitals", and a bare guess
 * cannot express that. Automatic reformatting is only ever driven by `strong`.
 *
 * And it is only ever a suggestion. The writer's explicit choice outranks it,
 * always, which is why `detectElementType` takes no document and mutates
 * nothing: it is a pure reading, and the editor decides what to do about it.
 */

import type { ElementType } from './constants';
import { parseCharacterCue } from './characters';
import { hasScenePrefix } from './scene-heading';
import { isTransition } from './transitions';

/** How sure the reading is. Only `strong` may drive automatic reformatting. */
export type DetectionConfidence = 'strong' | 'likely' | 'weak';

export interface Detection {
	type: ElementType;
	confidence: DetectionConfidence;
	/** Why, in a few words. Shown in the element indicator's tooltip. */
	reason: string;
}

export interface DetectContext {
	/** The element type of the block above, which decides a great deal. */
	previousType?: ElementType | null;
	/** Whether the block above has any text. An empty cue means dialogue follows. */
	previousHasText?: boolean;
	/** Names already used in this screenplay, which make a cue unmistakable. */
	knownCharacters?: readonly string[];
}

const ACTION: Detection = { type: 'action', confidence: 'weak', reason: 'Default' };

/**
 * Scene-heading shorthand a writer actually types.
 *
 * `hasScenePrefix` handles the canonical forms. This catches the abbreviations
 * that appear mid-draft - "i/e", "int/ext", a missing full stop - because a
 * writer typing quickly should not have to punctuate correctly to be understood.
 */
const LOOSE_SCENE_PREFIX = /^\s*(?:int|ext|i\/e|e\/i|int\/ext|ext\/int|int\.\/ext|est)\b[.\s/-]*/iu;

/** A line that is only capitals, digits and ordinary punctuation. */
function isAllCaps(text: string): boolean {
	const letters = text.replace(/[^\p{L}]/gu, '');
	return letters.length > 0 && letters === letters.toLocaleUpperCase();
}

function wordCount(text: string): number {
	return text.trim().split(/\s+/u).filter(Boolean).length;
}

/**
 * The vocabulary a camera direction opens with.
 *
 * Deliberately a list of openers rather than a pattern. A shot is recognised by
 * the words a writer starts one with, and anything cleverer would start claiming
 * character cues, which is the one mistake this module most needs to avoid.
 */
const SHOT_OPENERS: readonly string[] = [
	'angle on',
	'reverse angle',
	'new angle',
	'close on',
	'close up',
	'closeup',
	'extreme close',
	'wide on',
	'wide shot',
	'push in',
	'pull back',
	'pan to',
	'pan across',
	'tilt up',
	'tilt down',
	'tracking shot',
	'dolly in',
	'dolly out',
	'crane up',
	'crane down',
	'zoom in',
	'zoom out',
	'aerial shot',
	'aerial view',
	'insert',
	'back to scene',
	'series of shots',
	'montage',
	'match cut',
	'freeze frame',
	'split screen'
];

/** Whether a line opens with a phrase, on a word boundary. */
function startsWithPhrase(text: string, phrase: string): boolean {
	const lower = text.toLowerCase();
	if (!lower.startsWith(phrase)) return false;
	const next = lower.charAt(phrase.length);
	return next === '' || !/[\p{L}]/u.test(next);
}

/**
 * Read one line.
 *
 * The order of the checks is the order of certainty, not the order of the
 * screenplay: the things that cannot be anything else are settled first, so a
 * later, looser rule can never claim a line that an earlier, stricter one owns.
 */
export function detectElementType(raw: string, context: DetectContext = {}): Detection {
	const text = raw.trim();
	if (text.length === 0) {
		// An empty line after a cue is where dialogue goes. Nothing else about an
		// empty line is knowable, so every other case stays action.
		if (context.previousType === 'character') {
			return { type: 'dialogue', confidence: 'strong', reason: 'Follows a character cue' };
		}
		if (context.previousType === 'parenthetical') {
			return { type: 'dialogue', confidence: 'strong', reason: 'Follows a parenthetical' };
		}
		return ACTION;
	}

	// A parenthetical is unambiguous: wrapped in brackets, and beneath a speaker.
	if (/^\(.*\)?$/u.test(text) && text.startsWith('(')) {
		const speaking = context.previousType === 'character' || context.previousType === 'dialogue';
		if (speaking) {
			return { type: 'parenthetical', confidence: 'strong', reason: 'Bracketed, under a speaker' };
		}
	}

	if (hasScenePrefix(text)) {
		return { type: 'scene_heading', confidence: 'strong', reason: 'Begins with INT. or EXT.' };
	}

	if (isTransition(text)) {
		return { type: 'transition', confidence: 'strong', reason: 'A standard transition' };
	}

	// "CUT TO:" is caught above; this catches a transition the writer invented,
	// which is capitals ending in a colon and short.
	if (isAllCaps(text) && text.endsWith(':') && wordCount(text) <= 5) {
		return { type: 'transition', confidence: 'likely', reason: 'Capitals ending in a colon' };
	}

	// Loose scene shorthand, after the strict forms have had their chance.
	if (LOOSE_SCENE_PREFIX.test(text)) {
		return { type: 'scene_heading', confidence: 'likely', reason: 'Scene-heading shorthand' };
	}

	/*
	 * A shot, before a cue gets the chance to claim it.
	 *
	 * "ANGLE ON THE WATER" is capitals and short, which is exactly the shape of a
	 * character cue, so the only thing separating them is the vocabulary a camera
	 * direction begins with. Matched on the opening words rather than anywhere in
	 * the line, because "she moves into a CLOSE UP" is action describing a shot,
	 * not a shot.
	 */
	if (isAllCaps(text)) {
		const opener = SHOT_OPENERS.find((candidate) => startsWithPhrase(text, candidate));
		if (opener) {
			return { type: 'shot', confidence: 'likely', reason: `Camera direction: ${opener}` };
		}
	}

	if (isAllCaps(text)) {
		const { name } = parseCharacterCue(text);
		const known = context.knownCharacters?.some(
			(candidate) => candidate.toLocaleUpperCase() === name
		);

		// A name this screenplay already uses is not a guess.
		if (known) {
			return { type: 'character', confidence: 'strong', reason: 'A character in this screenplay' };
		}
		// Capitals ending in a full stop is a sentence shouted, not a cue.
		if (/[.!?]$/u.test(text)) {
			return { type: 'action', confidence: 'likely', reason: 'Capitals, but a full sentence' };
		}
		// A cue is short. Four words is generous; beyond that it is action.
		if (wordCount(text) <= 4) {
			const afterSomethingSpoken =
				context.previousType === 'dialogue' || context.previousType === 'parenthetical';
			return {
				type: 'character',
				confidence: afterSomethingSpoken ? 'likely' : 'weak',
				reason: 'Short line in capitals'
			};
		}
		return { type: 'action', confidence: 'likely', reason: 'A long line in capitals' };
	}

	// Ordinary text under a speaker continues the speech.
	if (context.previousType === 'character' || context.previousType === 'parenthetical') {
		return { type: 'dialogue', confidence: 'strong', reason: 'Follows a character cue' };
	}
	if (context.previousType === 'dialogue' && context.previousHasText) {
		return { type: 'dialogue', confidence: 'likely', reason: 'Continues the speech' };
	}

	return ACTION;
}

/**
 * Whether a detection is confident enough to reformat on the writer's behalf.
 *
 * The bar is deliberately high. Reformatting a line the writer meant differently
 * costs them an undo and a moment of distrust, and distrust of automatic
 * formatting is expensive to win back: they start watching the software instead
 * of writing.
 */
export function shouldAutoApply(detection: Detection): boolean {
	return detection.confidence === 'strong';
}
