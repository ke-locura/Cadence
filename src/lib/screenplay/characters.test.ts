import { describe, expect, it } from 'vitest';
import {
	collectCharacterUsage,
	formatCharacterCue,
	parseCharacterCue,
	suggestCharacters
} from './characters';
import { createCharacterCue, createDialogue, createScriptDocument } from './factories';

const TS = '2026-01-01T00:00:00.000Z';

describe('parseCharacterCue', () => {
	it('keeps a bare name without an extension', () => {
		expect(parseCharacterCue('MAYA')).toEqual({ name: 'MAYA', extension: null });
	});

	it('separates a recognised extension from the canonical name', () => {
		expect(parseCharacterCue('MAYA (V.O.)')).toEqual({ name: 'MAYA', extension: 'V.O.' });
		expect(parseCharacterCue("maya (cont'd)")).toEqual({ name: 'MAYA', extension: "CONT'D" });
	});

	it('does not drop an unrecognised parenthetical', () => {
		expect(parseCharacterCue('MAYA (SINGING)')).toEqual({
			name: 'MAYA (SINGING)',
			extension: null
		});
	});
});

describe('formatCharacterCue', () => {
	it('joins name and extension for display', () => {
		expect(formatCharacterCue('maya', 'V.O.')).toBe('MAYA (V.O.)');
		expect(formatCharacterCue('maya', null)).toBe('MAYA');
	});
});

function castDocument() {
	return createScriptDocument({
		createdAt: TS,
		elements: [
			createCharacterCue({ id: 'c1', position: 0, createdAt: TS, metadata: { name: 'MAYA' } }),
			createDialogue({ id: 'd1', position: 1, createdAt: TS, text: 'One.' }),
			createCharacterCue({
				id: 'c2',
				position: 2,
				createdAt: TS,
				metadata: { name: 'MAYA', extension: 'V.O.' }
			}),
			createCharacterCue({ id: 'c3', position: 3, createdAt: TS, metadata: { name: 'MASON' } }),
			createCharacterCue({ id: 'c4', position: 4, createdAt: TS, metadata: { name: 'MAYA' } })
		]
	});
}

describe('collectCharacterUsage', () => {
	it('aggregates cues by canonical name and tracks extensions separately', () => {
		const usage = collectCharacterUsage(castDocument());
		const maya = usage.find((u) => u.name === 'MAYA');
		expect(maya?.count).toBe(3);
		expect(maya?.extensions).toEqual(['V.O.']);
	});
});

describe('suggestCharacters', () => {
	it('ranks by frequency and recency, not alphabetically', () => {
		const ranked = suggestCharacters(castDocument(), 'MA');
		expect(ranked.map((u) => u.name)).toEqual(['MAYA', 'MASON']);
	});

	it('filters by typed prefix', () => {
		const ranked = suggestCharacters(castDocument(), 'MAS');
		expect(ranked.map((u) => u.name)).toEqual(['MASON']);
	});

	it('ranks exact prefixes ahead of fuzzy matches and can exclude the active cue', () => {
		const fuzzy = suggestCharacters(castDocument(), 'MN');
		expect(fuzzy.map((u) => u.name)).toEqual(['MASON']);
		const withoutActiveMason = suggestCharacters(castDocument(), 'MA', 'c3');
		expect(withoutActiveMason.map((u) => u.name)).toEqual(['MAYA']);
	});
});
