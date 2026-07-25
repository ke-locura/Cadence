import { describe, expect, it } from 'vitest';
import {
	getCharacterDisplayName,
	getElementsForScene,
	isCharacterCue,
	isDialogue,
	isDialogueRelatedElement,
	isSceneHeading,
	isTitlePageField,
	sortElementsByPosition
} from './guards';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createTitlePageField
} from './factories';
import type { ScreenplayElement } from './types';

const TS = '2026-01-01T00:00:00.000Z';

describe('type guards', () => {
	it('narrows by element type', () => {
		const heading = createSceneHeading({ createdAt: TS });
		const cue = createCharacterCue({ createdAt: TS });
		const dialogue = createDialogue({ createdAt: TS });
		const title = createTitlePageField({ createdAt: TS });

		expect(isSceneHeading(heading)).toBe(true);
		expect(isSceneHeading(cue)).toBe(false);
		expect(isCharacterCue(cue)).toBe(true);
		expect(isDialogue(dialogue)).toBe(true);
		expect(isTitlePageField(title)).toBe(true);
	});

	it('recognises dialogue-related elements', () => {
		expect(isDialogueRelatedElement(createCharacterCue({ createdAt: TS }))).toBe(true);
		expect(isDialogueRelatedElement(createDialogue({ createdAt: TS }))).toBe(true);
		expect(isDialogueRelatedElement(createParenthetical({ createdAt: TS }))).toBe(true);
		expect(isDialogueRelatedElement(createAction({ createdAt: TS }))).toBe(false);
	});
});

describe('getElementsForScene', () => {
	it('returns only the elements belonging to a scene', () => {
		const elements = [
			createAction({ id: 'a', position: 0, sceneId: 'scene-1', createdAt: TS }),
			createAction({ id: 'b', position: 1, sceneId: 'scene-2', createdAt: TS }),
			createAction({ id: 'c', position: 2, sceneId: 'scene-1', createdAt: TS })
		];
		const result = getElementsForScene(elements, 'scene-1');
		expect(result.map((el) => el.id)).toEqual(['a', 'c']);
	});
});

describe('sortElementsByPosition', () => {
	it('sorts ascending without mutating the input and is stable for ties', () => {
		const input: ScreenplayElement[] = [
			createAction({ id: 'a', position: 1, createdAt: TS }),
			createAction({ id: 'b', position: 1, createdAt: TS }),
			createAction({ id: 'c', position: 0, createdAt: TS })
		];
		const sorted = sortElementsByPosition(input);

		expect(sorted.map((el) => el.id)).toEqual(['c', 'a', 'b']);
		expect(sorted).not.toBe(input);
		expect(input.map((el) => el.id)).toEqual(['a', 'b', 'c']);
	});
});

describe('getCharacterDisplayName', () => {
	it('formats names with and without extensions', () => {
		expect(getCharacterDisplayName({ name: 'MAYA', extension: null })).toBe('MAYA');
		expect(getCharacterDisplayName({ name: 'MAYA', extension: 'V.O.' })).toBe('MAYA (V.O.)');
		expect(getCharacterDisplayName({ name: 'MAYA', extension: "CONT'D" })).toBe("MAYA (CONT'D)");
	});
});
