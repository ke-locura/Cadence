import { describe, expect, it } from 'vitest';
import { detectElementType, shouldAutoApply, type DetectContext } from './detect';
import type { ElementType } from './constants';

/**
 * The messy corpus.
 *
 * Screenplays are not typed cleanly. Writers drop the full stop, use a slash
 * instead of a dot, shout a line of action, name a character nobody has met yet,
 * and start a camera direction that looks exactly like a cue. Each line below is
 * one of those, with the answer it must produce.
 *
 * `apply` is the second column and the more important one. It records whether
 * Cadence is allowed to reformat the line on the writer's behalf, and most of
 * these say no: the corpus exists as much to pin what stays a suggestion as to
 * pin what is recognised.
 */

interface Case {
	line: string;
	type: ElementType;
	/** Whether a strong reading permits automatic reformatting. */
	apply: boolean;
	context?: DetectContext;
	why: string;
}

const CAST = ['GITTES', 'EVELYN', 'DETECTIVE DIXON'];

const CORPUS: readonly Case[] = [
	// Scene headings, written properly and written in a hurry.
	{ line: 'INT. OFFICE - DAY', type: 'scene_heading', apply: true, why: 'canonical' },
	{ line: 'EXT. STREET - NIGHT', type: 'scene_heading', apply: true, why: 'canonical' },
	{ line: 'INT./EXT. CAR - DAY', type: 'scene_heading', apply: true, why: 'both sides' },
	{ line: 'INT KITCHEN - DAY', type: 'scene_heading', apply: false, why: 'missing full stop' },
	{ line: 'ext. alley - night', type: 'scene_heading', apply: true, why: 'lowercase' },
	{ line: 'I/E. TRUCK - DAWN', type: 'scene_heading', apply: true, why: 'slash shorthand' },
	{
		line: 'EST. LOS ANGELES - DAY',
		type: 'scene_heading',
		apply: false,
		why: 'establishing shorthand'
	},
	{
		line: 'INT.  DINER   -  NIGHT',
		type: 'scene_heading',
		apply: true,
		why: 'inconsistent spacing'
	},

	// Lines that look like scene headings and are not.
	{
		line: 'Interiors bore him.',
		type: 'action',
		apply: false,
		why: 'a word that begins with int'
	},
	{
		line: 'She heads into the exterior corridor.',
		type: 'action',
		apply: false,
		why: 'exterior mid-sentence'
	},

	// Character cues, including the ones that are not.
	{
		line: 'GITTES',
		type: 'character',
		apply: true,
		context: { knownCharacters: CAST },
		why: 'a name the screenplay uses'
	},
	{
		line: "GITTES (CONT'D)",
		type: 'character',
		apply: true,
		context: { knownCharacters: CAST },
		why: 'continuation extension'
	},
	{
		line: 'GITTES (V.O.)',
		type: 'character',
		apply: true,
		context: { knownCharacters: CAST },
		why: 'voice over'
	},
	{
		line: 'DETECTIVE DIXON',
		type: 'character',
		apply: true,
		context: { knownCharacters: CAST },
		why: 'a two word name'
	},
	{
		line: 'MAN IN HAT',
		type: 'character',
		apply: false,
		why: 'unknown, and equally a shouted direction'
	},
	{
		line: 'HE SLAMS THE DOOR.',
		type: 'action',
		apply: false,
		why: 'capitals ending a sentence'
	},
	{
		line: 'THE ROOM IS COLD AND FULL OF PAPER AND SMOKE',
		type: 'action',
		apply: false,
		why: 'too long to be a cue'
	},

	// Camera directions, which are the shape of a cue.
	{ line: 'ANGLE ON THE WATER', type: 'shot', apply: false, why: 'camera direction' },
	{ line: 'CLOSE ON HER HANDS', type: 'shot', apply: false, why: 'camera direction' },
	{ line: 'BACK TO SCENE', type: 'shot', apply: false, why: 'camera direction' },
	{ line: 'MONTAGE', type: 'shot', apply: false, why: 'sequence marker' },

	// Transitions, standard and invented.
	{ line: 'CUT TO:', type: 'transition', apply: true, why: 'standard' },
	{ line: 'DISSOLVE TO:', type: 'transition', apply: true, why: 'standard' },
	{ line: 'SMASH TO BLACK:', type: 'transition', apply: false, why: 'invented, by shape' },

	// Dialogue and parentheticals, which depend on what came before.
	{
		line: 'You know what happened here.',
		type: 'dialogue',
		apply: true,
		context: { previousType: 'character' },
		why: 'under a cue'
	},
	{
		line: 'I never said that.',
		type: 'dialogue',
		apply: true,
		context: { previousType: 'parenthetical' },
		why: 'under a direction'
	},
	{
		line: '(under her breath)',
		type: 'parenthetical',
		apply: true,
		context: { previousType: 'character' },
		why: 'bracketed beneath a speaker'
	},
	{
		line: '(quietly',
		type: 'parenthetical',
		apply: true,
		context: { previousType: 'dialogue' },
		why: 'still being typed'
	},
	{
		line: '(a beat)',
		type: 'action',
		apply: false,
		context: { previousType: 'action' },
		why: 'bracketed, but nobody is speaking'
	},

	// Ordinary prose.
	{
		line: 'She crosses the room and opens the window.',
		type: 'action',
		apply: false,
		why: 'plain action'
	},
	{
		line: 'Rain on the glass.',
		type: 'action',
		apply: false,
		context: { previousType: 'action' },
		why: 'a fragment is still action'
	}
];

describe('the messy corpus', () => {
	for (const entry of CORPUS) {
		it(`reads ${JSON.stringify(entry.line)} as ${entry.type} (${entry.why})`, () => {
			const detection = detectElementType(entry.line, entry.context ?? {});
			expect(detection.type).toBe(entry.type);
			expect(shouldAutoApply(detection)).toBe(entry.apply);
		});
	}

	/**
	 * The property behind the whole table: Cadence changes the writer's text only
	 * where the reading is unambiguous, and every other case is a suggestion.
	 */
	it('never reformats a line it is not certain about', () => {
		for (const entry of CORPUS) {
			const detection = detectElementType(entry.line, entry.context ?? {});
			if (detection.confidence !== 'strong') {
				expect(shouldAutoApply(detection), entry.line).toBe(false);
			}
		}
	});

	it('gives every reading a reason the interface can show', () => {
		for (const entry of CORPUS) {
			const detection = detectElementType(entry.line, entry.context ?? {});
			expect(detection.reason.length, entry.line).toBeGreaterThan(0);
		}
	});
});

/**
 * What the model now stores, and the one thing it deliberately does not.
 *
 * This pin previously recorded that Centered, Lyrics, Section and Synopsis were
 * all absent, and it failed the day three of them landed - which is exactly what
 * it was for. Three are now real element types.
 *
 * Synopsis is not, and that is a decision rather than an omission. A scene
 * heading already carries `summary`, which the outline and the scene inspector
 * both edit; adding a synopsis element would have been a second place for the
 * same fact to live and the two would eventually disagree.
 */
describe('the element model', () => {
	it('stores the three new screenplay elements', async () => {
		const { ELEMENT_TYPES } = await import('./constants');
		for (const added of ['centered', 'lyrics', 'section']) {
			expect(ELEMENT_TYPES).toContain(added);
		}
	});

	it('keeps synopsis as scene metadata rather than an element', async () => {
		const { ELEMENT_TYPES } = await import('./constants');
		expect(ELEMENT_TYPES).not.toContain('synopsis');

		// The canonical home for it, which is what an element type would duplicate.
		const { createSceneHeading } = await import('./factories');
		expect(createSceneHeading()).toHaveProperty('metadata.summary');
	});

	/** Sections organise the document; act breaks are production information. */
	it('treats sections as writer-only and act breaks as script', async () => {
		const { isWriterOnlyElement } = await import('./constants');
		expect(isWriterOnlyElement('section')).toBe(true);
		expect(isWriterOnlyElement('note')).toBe(true);
		expect(isWriterOnlyElement('act_break')).toBe(false);
		expect(isWriterOnlyElement('centered')).toBe(false);
		expect(isWriterOnlyElement('lyrics')).toBe(false);
	});
});
