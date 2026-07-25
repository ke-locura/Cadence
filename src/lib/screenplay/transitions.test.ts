import { describe, expect, it } from 'vitest';
import { isTransition, normaliseTransition, suggestTransitions } from './transitions';

describe('suggestTransitions', () => {
	it('returns all transitions for empty input', () => {
		expect(suggestTransitions('')).toContain('CUT TO:');
		expect(suggestTransitions('')).toContain('FADE OUT.');
		expect(suggestTransitions('')).toContain('HARD CUT TO:');
		expect(suggestTransitions('')).toContain('FADE TO BLACK.');
	});

	it('matches by prefix, ignoring case and punctuation', () => {
		expect(suggestTransitions('cut')).toEqual(expect.arrayContaining(['CUT TO:']));
		expect(suggestTransitions('fade')).toEqual(
			expect.arrayContaining(['FADE IN:', 'FADE OUT.', 'FADE TO:'])
		);
	});

	it('matches an interior word', () => {
		expect(suggestTransitions('cut')).toEqual(
			expect.arrayContaining(['SMASH CUT TO:', 'MATCH CUT TO:'])
		);
	});
});

describe('isTransition / normaliseTransition', () => {
	it('recognises canonical transitions case-insensitively', () => {
		expect(isTransition('CUT TO:')).toBe(true);
		expect(isTransition('cut to:')).toBe(true);
		expect(isTransition('a normal sentence')).toBe(false);
	});

	it('normalises loosely typed transitions', () => {
		expect(normaliseTransition('cut to')).toBe('CUT TO:');
		expect(normaliseTransition('dissolve to')).toBe('DISSOLVE TO:');
	});
});
