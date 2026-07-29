import { describe, expect, it } from 'vitest';
import { characterScreenTime, sceneRhythm } from './insights';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument
} from './factories';
import { reindexPositions } from './commands';

/**
 * Every bar these functions feed is a claim about the script, so the tests
 * are claims about a small script whose truth is checkable by hand.
 */

function twoSceneScript() {
	return createScriptDocument({
		elements: reindexPositions([
			createSceneHeading({ id: 'h1', sceneId: 'scene-1', text: 'INT. KITCHEN - DAY' }),
			createAction({ id: 'a1', sceneId: 'scene-1', text: 'Four words of action.' }),
			createCharacterCue({ id: 'c1', sceneId: 'scene-1', metadata: { name: 'SARAH' } }),
			createParenthetical({ id: 'p1', sceneId: 'scene-1', text: '(dry)' }),
			createDialogue({ id: 'd1', sceneId: 'scene-1', text: 'Six spoken words from Sarah here.' }),
			createSceneHeading({ id: 'h2', sceneId: 'scene-2', text: 'EXT. STREET - NIGHT' }),
			createCharacterCue({ id: 'c2', sceneId: 'scene-2', metadata: { name: 'Sarah' } }),
			createDialogue({ id: 'd2', sceneId: 'scene-2', text: 'Two words.' }),
			createCharacterCue({ id: 'c3', sceneId: 'scene-2', metadata: { name: 'DIMA' } }),
			createDialogue({ id: 'd3', sceneId: 'scene-2', text: 'One.' })
		])
	});
}

describe('sceneRhythm', () => {
	it('reports each scene in order with its word weight and dialogue lean', () => {
		const rhythm = sceneRhythm(twoSceneScript());
		expect(rhythm.map((entry) => entry.number)).toEqual([1, 2]);

		// Scene one: heading 4 + action 4 + cue 1 + paren 1 + dialogue 6 words.
		const [kitchen, street] = rhythm;
		expect(kitchen.heading).toBe('INT. KITCHEN - DAY');
		expect(kitchen.words).toBeGreaterThan(0);
		expect(kitchen.dialogueShare).toBeGreaterThan(0);
		expect(kitchen.dialogueShare).toBeLessThan(1);

		// Scene two is nearly all dialogue, so its lean is higher.
		expect(street.dialogueShare).toBeGreaterThan(kitchen.dialogueShare);
	});

	it('is empty for a script with no scenes', () => {
		expect(sceneRhythm(createScriptDocument({ elements: [] }))).toEqual([]);
	});
});

describe('characterScreenTime', () => {
	it('assigns dialogue to the most recent cue, across parentheticals', () => {
		const [sarah, dima] = characterScreenTime(twoSceneScript());
		expect(sarah.name).toBe('SARAH');
		expect(sarah.words).toBe(8);
		expect(dima.name).toBe('DIMA');
		expect(dima.words).toBe(1);
	});

	it('groups the same character across inconsistent casing', () => {
		const entries = characterScreenTime(twoSceneScript());
		// "SARAH" and "Sarah" are one person speaking in two scenes.
		expect(entries).toHaveLength(2);
		expect(entries[0].scenes).toBe(2);
	});

	it('reports shares of all spoken words that sum to one', () => {
		const entries = characterScreenTime(twoSceneScript());
		const total = entries.reduce((sum, entry) => sum + entry.share, 0);
		expect(total).toBeCloseTo(1, 10);
	});

	it('caps the list at the requested size, keeping the largest voices', () => {
		const entries = characterScreenTime(twoSceneScript(), 1);
		expect(entries).toHaveLength(1);
		expect(entries[0].name).toBe('SARAH');
	});

	it('reports nothing for a silent script', () => {
		const silent = createScriptDocument({
			elements: reindexPositions([
				createSceneHeading({ id: 'h', sceneId: 's', text: 'INT. VOID - NIGHT' }),
				createAction({ id: 'a', sceneId: 's', text: 'Nothing is said.' })
			])
		});
		expect(characterScreenTime(silent)).toEqual([]);
	});
});
