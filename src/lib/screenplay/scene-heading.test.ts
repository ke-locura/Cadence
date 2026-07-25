import { describe, expect, it } from 'vitest';
import {
	formatSceneHeading,
	hasScenePrefix,
	parseSceneHeading,
	suggestScenePrefixes,
	suggestTimeOfDay
} from './scene-heading';

describe('parseSceneHeading', () => {
	it('splits prefix, location and time of day', () => {
		expect(parseSceneHeading('INT. COFFEE SHOP - DAY')).toEqual({
			interiorExterior: 'INT.',
			location: 'COFFEE SHOP',
			timeOfDay: 'DAY'
		});
	});

	it('handles a heading without a time of day', () => {
		expect(parseSceneHeading('EXT. ROOFTOP')).toEqual({
			interiorExterior: 'EXT.',
			location: 'ROOFTOP',
			timeOfDay: null
		});
	});

	it('recognises compound prefixes', () => {
		expect(parseSceneHeading('INT./EXT. CAR - NIGHT').interiorExterior).toBe('INT./EXT.');
		expect(parseSceneHeading('I/E. CAR - NIGHT').interiorExterior).toBe('I/E.');
	});

	it('uppercases location and time', () => {
		const parsed = parseSceneHeading('int. coffee shop - day');
		expect(parsed.location).toBe('COFFEE SHOP');
		expect(parsed.timeOfDay).toBe('DAY');
	});

	it('accepts typographic scene separators', () => {
		expect(parseSceneHeading('INT. APARTMENT – NIGHT').timeOfDay).toBe('NIGHT');
		expect(parseSceneHeading('EXT. STREET — SAME TIME').timeOfDay).toBe('SAME TIME');
	});
});

describe('formatSceneHeading', () => {
	it('is the inverse of parsing for a full heading', () => {
		const parsed = parseSceneHeading('INT. COFFEE SHOP - DAY');
		expect(formatSceneHeading(parsed)).toBe('INT. COFFEE SHOP - DAY');
	});
});

describe('scene-heading suggestions', () => {
	it('suggests prefixes matching typed input', () => {
		expect(suggestScenePrefixes('INT')).toContain('INT.');
		expect(suggestScenePrefixes('INT')).toContain('INT./EXT.');
		expect(suggestScenePrefixes('I')).toContain('I/E.');
		expect(suggestScenePrefixes('EXT')).not.toContain('INT.');
	});

	it('suggests time-of-day tokens', () => {
		expect(suggestTimeOfDay('')).toContain('CONTINUOUS');
		expect(suggestTimeOfDay('MO')).toEqual(expect.arrayContaining(['MORNING', 'MOMENTS LATER']));
		expect(suggestTimeOfDay('NIGHT')).toEqual(['NIGHT']);
		expect(suggestTimeOfDay('SAME')).toEqual(['SAME TIME']);
	});
});

describe('hasScenePrefix', () => {
	it('detects a leading interior/exterior prefix', () => {
		expect(hasScenePrefix('INT. HOUSE')).toBe(true);
		expect(hasScenePrefix('A quiet street')).toBe(false);
	});
});
