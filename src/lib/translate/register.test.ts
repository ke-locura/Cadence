import { describe, expect, it } from 'vitest';
import { needsReview, profanityIntensity, readRegister } from './register';

/**
 * These tests are about detection, not translation.
 *
 * The distinction is the whole design: Cadence can tell that "Yeah, right." is
 * sarcasm and that "fuck off" is at full strength, and it can pass that to a
 * provider or flag it for the writer. It cannot make a context-free translator
 * act on it. What is asserted here is the part Cadence is actually responsible
 * for.
 */

describe('slang and colloquial language', () => {
	it('finds the contracted forms a character chose deliberately', () => {
		for (const line of ['gonna', 'wanna', 'gimme a second', "ain't", 'dunno', 'lemme go']) {
			expect(readRegister(line).flags, line).toContain('slang');
		}
	});

	it('finds conversational address', () => {
		for (const line of ['Hey, bro.', 'Come on, dude.', 'Nice one, pal.']) {
			expect(readRegister(line).flags, line).toContain('slang');
		}
	});

	it('leaves plain prose alone', () => {
		const reading = readRegister('She crosses the room and opens the window.');
		expect(reading.flags).toEqual([]);
		expect(reading.risk).toBe(0);
	});

	/** The reason whole-word matching exists: `ass` must not fire inside `passage`. */
	it('does not fire on a substring inside an ordinary word', () => {
		expect(readRegister('He reads the passage aloud.').flags).not.toContain('profanity');
		expect(readRegister('The class begins.').flags).not.toContain('profanity');
	});
});

describe('idioms', () => {
	it('treats a leg-pull as an idiom rather than a leg', () => {
		const reading = readRegister("He's pulling my leg.");
		expect(reading.flags).toContain('idiom');
		expect(reading.matches).toContain('pulling my leg');
	});

	it('flags "Gimme a break." for contextual handling', () => {
		const reading = readRegister('Gimme a break.');
		expect(reading.flags).toContain('idiom');
		expect(needsReview(reading)).toBe(true);
	});

	it('rates an idiom as high risk, because literal rendering produces nonsense', () => {
		expect(readRegister('It cost an arm and a leg.').risk).toBeGreaterThanOrEqual(0.9);
	});
});

describe('profanity', () => {
	it('preserves the grading rather than treating all profanity alike', () => {
		expect(profanityIntensity('Damn.')).toBe(1);
		expect(profanityIntensity('That is bullshit.')).toBe(2);
		expect(profanityIntensity('Fuck off.')).toBe(3);
	});

	it('rates the strongest profanity highest, because it is what gets sanitised', () => {
		expect(readRegister('Fuck off.').risk).toBeGreaterThan(readRegister('Damn.').risk);
	});

	it('reports nothing for a clean line', () => {
		expect(profanityIntensity('He closes the door.')).toBe(0);
	});

	it('takes the strongest term when a line carries several', () => {
		expect(profanityIntensity('Damn it, you son of a bitch, fuck off.')).toBe(3);
	});
});

describe('sarcasm', () => {
	it('reads "Yeah, right." as sarcasm rather than agreement', () => {
		const reading = readRegister('Yeah, right.');
		expect(reading.flags).toContain('sarcasm');
		expect(needsReview(reading)).toBe(true);
	});

	/**
	 * A parenthetical is the strongest signal available and outranks the phrase
	 * list: the writer has said outright how the line is meant.
	 */
	it('believes the parenthetical over the words', () => {
		const reading = readRegister('That went well.', { direction: 'dryly' });
		expect(reading.flags).toContain('sarcasm');
		expect(reading.risk).toBeGreaterThanOrEqual(0.95);
	});

	it('does not call an ordinary statement sarcastic', () => {
		expect(readRegister('The car is parked outside.').flags).not.toContain('sarcasm');
	});
});

describe('spoken grammar', () => {
	it('notices contractions without treating them as a problem', () => {
		const reading = readRegister("I don't know what he's doing.");
		expect(reading.flags).toContain('contraction');
		// Low risk on purpose: a review list containing every contraction in a
		// screenplay is a list nobody reads to the end.
		expect(needsReview(reading)).toBe(false);
	});

	it('notices a line that is cut off', () => {
		expect(readRegister('But I never said--').flags).toContain('interruption');
		expect(readRegister('Wait, I—').flags).toContain('interruption');
	});

	it('notices hesitation', () => {
		expect(readRegister('I... I do not know.').flags).toContain('hesitation');
		expect(readRegister('I d-don’t know.').flags).toContain('hesitation');
	});
});

describe('risk', () => {
	it('is the strongest signal, not the sum of them', () => {
		// An idiom with a contraction is not twice as hard as an idiom.
		const reading = readRegister("He's pulling my leg.");
		expect(reading.risk).toBeLessThanOrEqual(1);
		expect(reading.risk).toBe(readRegister('He is pulling my leg.').risk);
	});

	it('is zero for empty input', () => {
		expect(readRegister('   ').risk).toBe(0);
	});
});
