import { describe, expect, it } from 'vitest';
import { serializeToFountain, serializeToJson } from './serializer';
import { importFountainDocument, importJsonDocument, parseFountain } from './parser';
import { isCharacterCue } from './guards';
import { shortScreenplay } from './fixtures';
import { createCharacterCue, createDialogue, createScriptDocument, createShot } from './factories';

const TS = '2026-01-01T00:00:00.000Z';

describe('Fountain round-trip', () => {
	it('preserves the supported element structure', () => {
		const fountain = serializeToFountain(shortScreenplay);
		const result = importFountainDocument(fountain);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const types = result.document.elements.map((element) => element.type);
		expect(types).toEqual([
			'title_page_field',
			'scene_heading',
			'action',
			'character',
			'parenthetical',
			'dialogue',
			'transition'
		]);
	});

	it('keeps the canonical character name separate from its extension', () => {
		const doc = createScriptDocument({
			createdAt: TS,
			elements: [
				createCharacterCue({
					id: 'c1',
					position: 0,
					createdAt: TS,
					metadata: { name: 'MAYA', extension: 'V.O.' }
				}),
				createDialogue({ id: 'd1', position: 1, createdAt: TS, text: 'Testing.' })
			]
		});
		const parsed = parseFountain(serializeToFountain(doc));
		const cue = parsed.elements.find(isCharacterCue);
		expect(cue?.metadata.name).toBe('MAYA');
		expect(cue?.metadata.extension).toBe('V.O.');
	});

	it('preserves shot elements with a readable forced-action marker', () => {
		const document = createScriptDocument({
			createdAt: TS,
			elements: [createShot({ id: 'shot-1', position: 0, text: 'Close on the key', createdAt: TS })]
		});
		const fountain = serializeToFountain(document);
		const parsed = parseFountain(fountain);

		expect(fountain).toContain('!SHOT: CLOSE ON THE KEY');
		expect(parsed.elements).toHaveLength(1);
		expect(parsed.elements[0]).toMatchObject({ type: 'shot', text: 'CLOSE ON THE KEY' });
	});
});

describe('JSON import/export', () => {
	it('round-trips through canonical JSON', () => {
		const json = serializeToJson(shortScreenplay);
		const result = importJsonDocument(json);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.document.elements).toHaveLength(shortScreenplay.elements.length);
		}
	});

	it('rejects malformed JSON without throwing', () => {
		const result = importJsonDocument('{ not valid');
		expect(result.ok).toBe(false);
	});

	it('rejects JSON that is not a valid screenplay document', () => {
		const result = importJsonDocument(JSON.stringify({ id: 'x', elements: 'nope' }));
		expect(result.ok).toBe(false);
	});
});

describe('import guards', () => {
	it('rejects an empty Fountain file', () => {
		expect(importFountainDocument('   ').ok).toBe(false);
	});

	it('imports a minimal external Fountain screenplay', () => {
		const source = 'INT. HOUSE - DAY\n\nA plain description.\n\nMAYA\nHello there.\n';
		const result = importFountainDocument(source);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.document.elements.map((element) => element.type)).toEqual([
				'scene_heading',
				'action',
				'character',
				'dialogue'
			]);
		}
	});
});
