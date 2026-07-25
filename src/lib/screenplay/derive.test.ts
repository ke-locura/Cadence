import { describe, expect, it } from 'vitest';
import { deriveLocations, deriveOutline, deriveScenes } from './derive';
import {
	createAction,
	createCharacterCue,
	createSceneHeading,
	createScriptDocument
} from './factories';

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
			metadata: {
				interiorExterior: 'INT.',
				location: 'COFFEE SHOP',
				timeOfDay: 'DAY',
				keyTakeaways: ['Maya hides her fear.'],
				cardNotes: 'Keep the room quiet.',
				plannedCharacters: ['MAYA', 'JONAH']
			}
		}),
		createCharacterCue({
			id: 'c1',
			position: 1,
			sceneId: 'scene-1',
			createdAt: TS,
			metadata: { name: 'MAYA' }
		}),
		createSceneHeading({
			id: 's2',
			position: 2,
			sceneId: 'scene-2',
			createdAt: TS,
			text: 'EXT. COFFEE SHOP - NIGHT',
			metadata: { interiorExterior: 'EXT.', location: 'COFFEE SHOP', timeOfDay: 'NIGHT' }
		}),
		createAction({ id: 'a1', position: 3, sceneId: 'scene-2', createdAt: TS, text: 'Rain falls.' })
	]
});

describe('deriveScenes', () => {
	it('numbers scenes in document order and lists characters present', () => {
		const scenes = deriveScenes(doc);
		expect(scenes).toHaveLength(2);
		expect(scenes[0].number).toBe(1);
		expect(scenes[0].characters).toEqual(['MAYA']);
		expect(scenes[1].location).toBe('COFFEE SHOP');
		expect(scenes[0].cardStatus).toBe('idea');
		expect(scenes[0]).toMatchObject({
			keyTakeaways: ['Maya hides her fear.'],
			cardNotes: 'Keep the room quiet.',
			plannedCharacters: ['MAYA', 'JONAH']
		});
	});
});

describe('deriveOutline', () => {
	it('projects scenes with heading and page', () => {
		const outline = deriveOutline(doc);
		expect(outline.map((entry) => entry.heading)).toEqual([
			'INT. COFFEE SHOP - DAY',
			'EXT. COFFEE SHOP - NIGHT'
		]);
		expect(outline[0].page).toBeGreaterThanOrEqual(1);
	});
});

describe('deriveLocations', () => {
	it('merges a location used interior and exterior into "both"', () => {
		const locations = deriveLocations(doc);
		expect(locations).toHaveLength(1);
		expect(locations[0].name).toBe('COFFEE SHOP');
		expect(locations[0].usage).toBe('both');
		expect(locations[0].sceneCount).toBe(2);
	});
});
