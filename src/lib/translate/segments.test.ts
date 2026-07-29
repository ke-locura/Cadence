import { describe, expect, it } from 'vitest';
import {
	createActBreak,
	createAction,
	createCharacterCue,
	createDialogue,
	createNote,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createShot,
	createTitlePageField,
	createTransition,
	reindexPositions,
	type ScriptDocument
} from '$lib/screenplay';
import { applySegments, extractSegments, segmentKey, type TranslationSegment } from './segments';
import { translateSegments, type TranslationSession } from './engine';

/**
 * The contract under test: translation may change every word a reader sees,
 * and nothing else. Identities, order, links, formatting and the syntax that
 * makes a screenplay a screenplay all survive untouched.
 */

function fixture(): ScriptDocument {
	return createScriptDocument({
		title: 'The Last Broadcast',
		elements: reindexPositions([
			createTitlePageField({ text: 'The Last Broadcast', metadata: { field: 'title' } }),
			createSceneHeading({
				id: 'heading-church',
				// A scene's identity is the heading's own sceneId, which members share.
				sceneId: 'scene-church',
				text: 'INT. ABANDONED CHURCH - NIGHT',
				metadata: { interiorExterior: 'INT.', location: 'ABANDONED CHURCH', timeOfDay: 'NIGHT' }
			}),
			createAction({
				id: 'action-dust',
				text: 'Dust hangs in the light. The pews are empty.',
				sceneId: 'scene-church'
			}),
			createCharacterCue({
				id: 'cue-sarah',
				text: 'SARAH',
				sceneId: 'scene-church',
				metadata: { name: 'SARAH', extension: 'V.O.' }
			}),
			createParenthetical({ id: 'paren', text: '(whispering)', sceneId: 'scene-church' }),
			createDialogue({
				id: 'line-anyone',
				text: 'Is anyone there?',
				sceneId: 'scene-church',
				characterId: 'cue-sarah'
			}),
			createShot({ id: 'shot-altar', text: 'CLOSE ON THE ALTAR', sceneId: 'scene-church' }),
			createTransition({ id: 'cut', text: 'SMASH CUT TO:', sceneId: 'scene-church' }),
			createNote({ id: 'note-check', text: 'Check the bell tower continuity.' }),
			createActBreak({ id: 'act-one', text: 'END OF ACT ONE' }),
			createPageBreak({ id: 'break' })
		])
	});
}

/** A deterministic stand-in for the on-device model. */
const FAKE_DICTIONARY: Record<string, string> = {
	'ABANDONED CHURCH': 'église abandonnée',
	NIGHT: 'nuit',
	'Dust hangs in the light. The pews are empty.':
		'La poussière flotte dans la lumière. Les bancs sont vides.',
	whispering: 'chuchotant',
	'Is anyone there?': 'Il y a quelqu’un ?',
	'CLOSE ON THE ALTAR': 'gros plan sur l’autel',
	'SMASH CUT TO': 'cut brutal vers',
	'Check the bell tower continuity.': 'Vérifier le raccord du clocher.',
	'END OF ACT ONE': 'fin du premier acte',
	SARAH: 'SARA'
};

function fakeSession(calls?: string[]): TranslationSession {
	return {
		translate: async (text) => {
			calls?.push(text);
			const translated = FAKE_DICTIONARY[text];
			if (!translated) throw new Error(`fixture has no translation for "${text}"`);
			return translated;
		},
		dispose: () => {}
	};
}

const FR = { targetLanguage: 'fr', targetDirection: 'ltr' as const };

async function translated(
	document: ScriptDocument,
	options: { translateCharacterNames?: boolean } = {}
): Promise<{ segments: TranslationSegment[]; result: ScriptDocument }> {
	const segments = extractSegments(document, options);
	const map = await translateSegments(fakeSession(), segments);
	return { segments, result: applySegments(document, map, { ...FR, ...options }) };
}

describe('extractSegments', () => {
	it('holds screenplay syntax out of every payload', () => {
		const segments = extractSegments(fixture());
		const payloads = segments.map((segment) => segment.text);

		// No INT./EXT., no parentheses, no trailing colon, no page-break noise.
		for (const payload of payloads) {
			expect(payload).not.toMatch(/INT\.|EXT\./);
			expect(payload).not.toMatch(/^\(|\)$/);
			expect(payload).not.toMatch(/:$/);
		}
	});

	it('splits a scene heading into location and time so neither mangles the other', () => {
		const segments = extractSegments(fixture()).filter((s) => s.kind === 'scene_heading');
		expect(segments).toEqual([
			expect.objectContaining({ part: 'location', text: 'ABANDONED CHURCH' }),
			expect.objectContaining({ part: 'timeOfDay', text: 'NIGHT' })
		]);
	});

	it('leaves the title page and page breaks out entirely', () => {
		const segments = extractSegments(fixture());
		const ids = segments.map((segment) => segment.elementId);
		expect(ids).not.toContain('break');
		expect(segments.some((s) => s.text.includes('Last Broadcast'))).toBe(false);
	});

	it('keeps character names out unless the writer opts in', () => {
		const without = extractSegments(fixture());
		expect(without.some((s) => s.kind === 'character')).toBe(false);

		const withNames = extractSegments(fixture(), { translateCharacterNames: true });
		expect(withNames.filter((s) => s.kind === 'character')).toEqual([
			expect.objectContaining({ elementId: 'cue-sarah', text: 'SARAH' })
		]);
	});

	it('skips empty elements rather than sending blank strings to a model', () => {
		const document = createScriptDocument({
			elements: reindexPositions([createAction({ text: '   ' }), createDialogue({ text: '' })])
		});
		expect(extractSegments(document)).toEqual([]);
	});
});

describe('applySegments', () => {
	it('changes the words and nothing else', async () => {
		const source = fixture();
		const { result } = await translated(source);

		// Same skeleton: count, order, identity, type, links, formatting.
		expect(result.elements.map((e) => e.id)).toEqual(source.elements.map((e) => e.id));
		expect(result.elements.map((e) => e.type)).toEqual(source.elements.map((e) => e.type));
		expect(result.elements.map((e) => e.sceneId)).toEqual(source.elements.map((e) => e.sceneId));
		expect(result.elements.map((e) => e.characterId)).toEqual(
			source.elements.map((e) => e.characterId)
		);
		expect(result.elements.map((e) => e.formatting)).toEqual(
			source.elements.map((e) => e.formatting)
		);
	});

	it('reassembles the scene heading around its untranslated prefix', async () => {
		const { result } = await translated(fixture());
		const heading = result.elements.find((e) => e.id === 'heading-church');
		expect(heading?.text).toBe('INT. ÉGLISE ABANDONNÉE - NUIT');
		// The inspector reads metadata, so it moves with the text.
		expect(heading?.type === 'scene_heading' && heading.metadata.location).toBe(
			'ÉGLISE ABANDONNÉE'
		);
		expect(heading?.type === 'scene_heading' && heading.metadata.timeOfDay).toBe('NUIT');
	});

	it('restores parenthetical wrapping and the transition colon', async () => {
		const { result } = await translated(fixture());
		expect(result.elements.find((e) => e.id === 'paren')?.text).toBe('(chuchotant)');
		expect(result.elements.find((e) => e.id === 'cut')?.text).toBe('CUT BRUTAL VERS:');
	});

	it('sets shots and act breaks in capitals, as the format expects', async () => {
		const { result } = await translated(fixture());
		expect(result.elements.find((e) => e.id === 'shot-altar')?.text).toBe('GROS PLAN SUR L’AUTEL');
		expect(result.elements.find((e) => e.id === 'act-one')?.text).toBe('FIN DU PREMIER ACTE');
	});

	it('leaves character cues alone by default and renames them only on request', async () => {
		const untouched = await translated(fixture());
		const cue = untouched.result.elements.find((e) => e.id === 'cue-sarah');
		expect(cue?.text).toBe('SARAH');

		const renamed = await translated(fixture(), { translateCharacterNames: true });
		const renamedCue = renamed.result.elements.find((e) => e.id === 'cue-sarah');
		expect(renamedCue?.text).toBe('SARA');
		expect(renamedCue?.type === 'character' && renamedCue.metadata.name).toBe('SARA');
		// The extension is syntax, not prose, and stays put either way.
		expect(renamedCue?.type === 'character' && renamedCue.metadata.extension).toBe('V.O.');
	});

	it('records the new language and direction on the document', async () => {
		const source = fixture();
		const { segments } = await translated(source);
		const map = await translateSegments(fakeSession(), segments);

		const rtl = applySegments(source, map, { targetLanguage: 'ar', targetDirection: 'rtl' });
		expect(rtl.language).toBe('ar');
		expect(rtl.direction).toBe('rtl');
	});

	it('keeps original text where a translation is missing, leaving no holes', () => {
		const source = fixture();
		const segments = extractSegments(source);
		const partial = new Map([[segmentKey(segments[0]), 'ÉGLISE ABANDONNÉE']]);

		const result = applySegments(source, partial, FR);
		expect(result.elements.find((e) => e.id === 'action-dust')?.text).toBe(
			'Dust hangs in the light. The pews are empty.'
		);
		expect(result.elements.find((e) => e.id === 'heading-church')?.text).toBe(
			'INT. ÉGLISE ABANDONNÉE - NIGHT'
		);
	});

	it('a translation that changes nothing returns an equivalent document', () => {
		const source = fixture();
		const identity = new Map(
			extractSegments(source).map((segment) => [segmentKey(segment), segment.text])
		);
		const result = applySegments(source, identity, {
			targetLanguage: 'en',
			targetDirection: 'ltr'
		});
		expect(result.elements.map((e) => e.text)).toEqual(source.elements.map((e) => e.text));
	});
});

describe('translateSegments', () => {
	it('translates each distinct phrase once, not once per occurrence', async () => {
		const document = createScriptDocument({
			elements: reindexPositions([
				createTransition({ id: 't1', text: 'SMASH CUT TO:' }),
				createTransition({ id: 't2', text: 'SMASH CUT TO:' }),
				createTransition({ id: 't3', text: 'SMASH CUT TO:' })
			])
		});
		const segments = extractSegments(document);
		const calls: string[] = [];

		const map = await translateSegments(fakeSession(calls), segments);

		expect(calls).toEqual(['SMASH CUT TO']);
		// Every occurrence still receives the shared translation.
		expect(map.size).toBe(3);
	});

	it('reports progress over distinct phrases', async () => {
		const segments = extractSegments(fixture());
		const seen: Array<[number, number]> = [];
		await translateSegments(fakeSession(), segments, (done, total) => seen.push([done, total]));

		const total = seen[0]?.[1];
		expect(total).toBeGreaterThan(0);
		expect(seen.at(-1)).toEqual([total, total]);
	});
});
