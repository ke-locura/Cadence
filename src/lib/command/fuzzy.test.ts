import { describe, expect, it } from 'vitest';
import { fuzzyMatch, rank } from './fuzzy';

/**
 * The ordering is the contract, not the numbers.
 *
 * A writer typing three letters is aiming at something they already half know
 * the name of. What must hold is that the obvious answer comes first; the exact
 * scores are free to move.
 */

describe('ranking order', () => {
	it('puts an exact match above a prefix above a scattered one', () => {
		const exact = fuzzyMatch('runtime', 'Runtime').score;
		const prefix = fuzzyMatch('run', 'Runtime').score;
		const contained = fuzzyMatch('time', 'Runtime').score;
		const scattered = fuzzyMatch('rte', 'Runtime').score;

		expect(exact).toBeGreaterThan(prefix);
		expect(prefix).toBeGreaterThan(contained);
		expect(contained).toBeGreaterThan(scattered);
	});

	it('prefers a word start to a match in the middle of a word', () => {
		const wordStart = fuzzyMatch('board', 'Beat Board').score;
		const midWord = fuzzyMatch('oard', 'Beat Board').score;
		expect(wordStart).toBeGreaterThan(midWord);
	});

	/**
	 * How people actually drive a palette: two letters standing for two words.
	 * "bb" means Beat Board, and must beat the same letters buried inside a word.
	 */
	it('reads initials as initials', () => {
		expect(fuzzyMatch('bb', 'Beat Board').score).toBeGreaterThan(fuzzyMatch('bb', 'Abbey').score);
		expect(fuzzyMatch('os', 'Open Statistics').score).toBeGreaterThan(500);
	});
});

describe('matching', () => {
	it('is case-insensitive', () => {
		expect(fuzzyMatch('RUN', 'Runtime').score).toBeGreaterThan(0);
	});

	it('requires every character, in order', () => {
		expect(fuzzyMatch('rtm', 'Runtime').score).toBeGreaterThan(0);
		// 'rtn' has no n after the t, so it is not a subsequence at all.
		expect(fuzzyMatch('rtn', 'Runtime').score).toBe(0);
		expect(fuzzyMatch('rnx', 'Runtime').score).toBe(0);
		expect(fuzzyMatch('emit', 'Runtime').score).toBe(0);
	});

	it('reports where it matched, so the interface can mark it', () => {
		const match = fuzzyMatch('run', 'Runtime');
		expect(match.positions).toEqual([0, 1, 2]);
	});

	/** An empty query is how the palette shows its default list. */
	it('matches everything when nothing is typed', () => {
		expect(fuzzyMatch('', 'anything').score).toBeGreaterThan(0);
		expect(fuzzyMatch('   ', 'anything').score).toBeGreaterThan(0);
	});
});

describe('rank', () => {
	const items = ['Open Runtime', 'Open Outline', 'Open Notes & Comments', 'Create a snapshot'];

	it('drops what does not match and orders what does', () => {
		const results = rank('outl', items, (item) => item);
		expect(results).toHaveLength(1);
		expect(results[0].item).toBe('Open Outline');
	});

	it('tries every key it is given and keeps the best', () => {
		const scenes = [{ heading: 'INT. DINER - NIGHT', number: 'Scene 12' }];
		const byNumber = rank('12', scenes, (scene) => [scene.heading, scene.number]);
		const byHeading = rank('diner', scenes, (scene) => [scene.heading, scene.number]);
		expect(byNumber).toHaveLength(1);
		expect(byHeading).toHaveLength(1);
	});

	it('honours the limit', () => {
		expect(rank('o', items, (item) => item, 2)).toHaveLength(2);
	});

	/** The case from the brief: three letters should find the thing. */
	it('finds a character by two letters of their name', () => {
		const cast = ['DETECTIVE DIXON', 'EVELYN', 'GITTES'];
		const results = rank('de', cast, (name) => name);
		expect(results[0].item).toBe('DETECTIVE DIXON');
	});
});
