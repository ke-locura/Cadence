import { describe, expect, it } from 'vitest';
import { detectElementType, shouldAutoApply } from './detect';

/**
 * A corpus, not a handful of happy paths.
 *
 * The brief asks for deterministic tests against realistic material rather than
 * a claimed accuracy figure, so these are the lines writers actually type,
 * including the malformed ones: missing full stops, shorthand prefixes, capitals
 * that are not cues. Each case asserts what the line is *and*, where it matters,
 * how sure Cadence is allowed to be about it.
 */

describe('scene headings', () => {
	it('recognises the canonical forms', () => {
		for (const line of [
			'INT. GITTES OFFICE - DAY',
			'EXT. RESERVOIR - NIGHT',
			'INT./EXT. CAR - CONTINUOUS'
		]) {
			const detection = detectElementType(line);
			expect(detection.type, line).toBe('scene_heading');
			expect(shouldAutoApply(detection), line).toBe(true);
		}
	});

	it('tolerates the shorthand a writer types mid-draft', () => {
		for (const line of ['INT KITCHEN - DAY', 'ext alley night', 'I/E TRUCK - DAWN']) {
			expect(detectElementType(line).type, line).toBe('scene_heading');
		}
	});

	it('does not claim a line that merely begins with the word interior', () => {
		expect(detectElementType('Interiors bore him.').type).not.toBe('scene_heading');
	});
});

describe('transitions', () => {
	it('recognises the standard ones', () => {
		for (const line of ['CUT TO:', 'FADE OUT.', 'DISSOLVE TO:']) {
			expect(detectElementType(line).type, line).toBe('transition');
		}
	});

	it('recognises an invented transition by its shape', () => {
		const detection = detectElementType('SMASH TO BLACK:');
		expect(detection.type).toBe('transition');
		// Shape alone is not certainty, so it may suggest but not reformat.
		expect(shouldAutoApply(detection)).toBe(false);
	});
});

describe('character cues', () => {
	it('is certain about a name the screenplay already uses', () => {
		const detection = detectElementType('GITTES', { knownCharacters: ['GITTES', 'EVELYN'] });
		expect(detection.type).toBe('character');
		expect(shouldAutoApply(detection)).toBe(true);
	});

	it('recognises a cue with an extension', () => {
		expect(detectElementType('GITTES (V.O.)', { knownCharacters: ['GITTES'] }).type).toBe(
			'character'
		);
	});

	/**
	 * The hard case. A short line in capitals is the same shape as a cue and as a
	 * shouted stage direction, so an unknown name is offered weakly and never
	 * applied automatically.
	 */
	it('is unsure about an unknown short line in capitals', () => {
		const detection = detectElementType('MAN IN HAT');
		expect(detection.type).toBe('character');
		expect(shouldAutoApply(detection)).toBe(false);
	});

	it('does not mistake a shouted sentence for a cue', () => {
		expect(detectElementType('HE SLAMS THE DOOR.').type).toBe('action');
	});

	it('does not mistake a long line in capitals for a cue', () => {
		expect(detectElementType('THE ROOM IS COLD AND FULL OF PAPER AND SMOKE').type).toBe('action');
	});
});

describe('dialogue', () => {
	it('follows a character cue with certainty', () => {
		const detection = detectElementType('You know what happened here.', {
			previousType: 'character'
		});
		expect(detection.type).toBe('dialogue');
		expect(shouldAutoApply(detection)).toBe(true);
	});

	it('follows a parenthetical', () => {
		expect(detectElementType('I never said that.', { previousType: 'parenthetical' }).type).toBe(
			'dialogue'
		);
	});

	it('sends an empty line under a cue to dialogue', () => {
		const detection = detectElementType('', { previousType: 'character' });
		expect(detection.type).toBe('dialogue');
		expect(shouldAutoApply(detection)).toBe(true);
	});

	it('leaves an empty line elsewhere as action', () => {
		expect(detectElementType('', { previousType: 'action' }).type).toBe('action');
	});
});

describe('parentheticals', () => {
	it('recognises one beneath a speaker', () => {
		const detection = detectElementType('(under her breath)', { previousType: 'character' });
		expect(detection.type).toBe('parenthetical');
		expect(shouldAutoApply(detection)).toBe(true);
	});

	it('recognises one while it is still being typed', () => {
		expect(detectElementType('(quietly', { previousType: 'dialogue' }).type).toBe('parenthetical');
	});

	/** A bracketed aside in narration is action, not a direction to an actor. */
	it('does not claim a bracketed line that follows narration', () => {
		expect(detectElementType('(a beat)', { previousType: 'action' }).type).not.toBe(
			'parenthetical'
		);
	});
});

describe('action', () => {
	it('is what ordinary prose falls back to', () => {
		const detection = detectElementType('She crosses the room and opens the window.');
		expect(detection.type).toBe('action');
	});

	it('does not become dialogue when nobody is speaking', () => {
		expect(detectElementType('Rain on the glass.', { previousType: 'action' }).type).toBe('action');
	});
});

describe('the confidence bar', () => {
	/**
	 * The property that matters more than any individual case: Cadence only ever
	 * reformats what the writer typed when the reading is unambiguous. Everything
	 * else is offered, never imposed.
	 */
	it('never auto-applies anything below strong', () => {
		const uncertain = [
			detectElementType('MAN IN HAT'),
			detectElementType('SMASH TO BLACK:'),
			detectElementType('INT KITCHEN - DAY')
		];
		for (const detection of uncertain) {
			if (detection.confidence !== 'strong') expect(shouldAutoApply(detection)).toBe(false);
		}
	});

	it('gives every reading a reason the interface can show', () => {
		for (const line of ['INT. OFFICE - DAY', 'CUT TO:', 'She waits.', '(quietly)']) {
			expect(detectElementType(line, { previousType: 'character' }).reason.length).toBeGreaterThan(
				0
			);
		}
	});
});
