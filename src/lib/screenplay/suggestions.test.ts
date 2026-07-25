import { describe, expect, it } from 'vitest';
import { getSuggestions } from './suggestions';
import { createCharacterCue, createSceneHeading, createScriptDocument } from './factories';

const TS = '2026-01-01T00:00:00.000Z';

const doc = createScriptDocument({
	createdAt: TS,
	elements: [
		createSceneHeading({
			id: 's1',
			position: 0,
			sceneId: 'scene-1',
			createdAt: TS,
			text: 'INT. COFFEE SHOP - DAY',
			metadata: { interiorExterior: 'INT.', location: 'COFFEE SHOP', timeOfDay: 'DAY' }
		}),
		createCharacterCue({
			id: 'c1',
			position: 1,
			sceneId: 'scene-1',
			createdAt: TS,
			metadata: { name: 'MAYA' }
		})
	]
});

describe('getSuggestions – scene heading', () => {
	it('offers prefixes before one is chosen', () => {
		const result = getSuggestions(doc, 'scene_heading', 'INT');
		expect(result.kind).toBe('scene-prefix');
		expect(result.items.map((item) => item.value)).toContain('INT. ');
	});

	it('offers previously used locations and advances to time entry', () => {
		const result = getSuggestions(doc, 'scene_heading', 'INT. COF');
		expect(result.kind).toBe('scene-location');
		expect(result.items[0].value).toBe('INT. COFFEE SHOP - DAY');
	});

	it('excludes the active partial location from project history', () => {
		const result = getSuggestions(doc, 'scene_heading', 'INT. COF', {
			activeElementId: 's1'
		});
		expect(result.items).toHaveLength(0);
	});

	it('offers time-of-day tokens after the separator', () => {
		const result = getSuggestions(doc, 'scene_heading', 'INT. COFFEE SHOP - D');
		expect(result.kind).toBe('scene-time');
		expect(result.items.some((item) => item.value === 'INT. COFFEE SHOP - DAY')).toBe(true);
	});
});

describe('getSuggestions – character & transition', () => {
	it('suggests known characters', () => {
		const result = getSuggestions(doc, 'character', 'MA');
		expect(result.kind).toBe('character');
		expect(result.items.some((item) => item.value === 'MAYA')).toBe(true);
	});

	it('does not suggest the active partial character as project history', () => {
		const result = getSuggestions(doc, 'character', 'MA', { activeElementId: 'c1' });
		expect(result.items.some((item) => item.value === 'MAYA')).toBe(false);
	});

	it('suggests character extensions once a paren is opened', () => {
		const result = getSuggestions(doc, 'character', 'MAYA (V');
		expect(result.kind).toBe('character-extension');
		expect(result.items.some((item) => item.value === 'MAYA (V.O.)')).toBe(true);
	});

	it('suggests transitions', () => {
		const result = getSuggestions(doc, 'transition', 'CUT');
		expect(result.kind).toBe('transition');
		expect(result.items.some((item) => item.value === 'CUT TO:')).toBe(true);
	});

	it('offers nothing for plain action', () => {
		expect(getSuggestions(doc, 'action', 'The door opens.').items).toHaveLength(0);
	});
});
