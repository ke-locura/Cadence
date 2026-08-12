/**
 * The screenplay the translation tests run against.
 *
 * Built to contain, deliberately, everything the pipeline claims to handle:
 * two characters who do not speak alike, slang, an idiom, profanity at two
 * strengths, a sarcastic line marked by a parenthetical, a recurring
 * organisation, a location that appears twice, a transition, a shot and a title
 * page. A fixture that is only well-behaved prose would pass every test while
 * proving nothing.
 */

import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createShot,
	createTitlePageField,
	createTransition,
	type ScreenplayElement,
	type ScriptDocument
} from '$lib/screenplay';

const GITTES = 'character-gittes';
const EVELYN = 'character-evelyn';

export function buildTestScreenplay(): ScriptDocument {
	let position = 0;
	const at = () => position++;

	const elements: ScreenplayElement[] = [
		createTitlePageField({
			id: 'tp-title',
			text: 'CHINATOWN',
			position: at(),
			metadata: { field: 'title', label: null }
		}),
		createTitlePageField({
			id: 'tp-author',
			text: 'Robert Towne',
			position: at(),
			metadata: { field: 'author', label: null }
		}),
		createTitlePageField({
			id: 'tp-draft',
			text: 'Third revised draft',
			position: at(),
			metadata: { field: 'draft_date', label: null }
		}),

		createSceneHeading({
			id: 'sh-1',
			text: "INT. GITTES' OFFICE - DAY",
			position: at(),
			sceneId: 'scene-1',
			metadata: { interiorExterior: 'INT.', location: "GITTES' OFFICE", timeOfDay: 'DAY' }
		}),
		createAction({
			id: 'act-1',
			text: 'Gittes leans back. The Board has been on his mind all week.',
			position: at(),
			sceneId: 'scene-1'
		}),
		createCharacterCue({
			id: GITTES,
			text: 'GITTES',
			position: at(),
			sceneId: 'scene-1',
			metadata: { name: 'GITTES', extension: null }
		}),
		createDialogue({
			id: 'dlg-1',
			text: "You're gonna tell me the Board had nothing to do with it? Bullshit.",
			position: at(),
			sceneId: 'scene-1',
			characterId: GITTES
		}),
		createCharacterCue({
			id: EVELYN,
			text: 'EVELYN',
			position: at(),
			sceneId: 'scene-1',
			metadata: { name: 'EVELYN', extension: null }
		}),
		createParenthetical({
			id: 'par-1',
			text: '(sarcastic)',
			position: at(),
			sceneId: 'scene-1',
			characterId: EVELYN
		}),
		createDialogue({
			id: 'dlg-2',
			text: 'Yeah, right.',
			position: at(),
			sceneId: 'scene-1',
			characterId: EVELYN
		}),
		createDialogue({
			id: 'dlg-3',
			text: 'I would prefer that you did not raise your voice in this office.',
			position: at(),
			sceneId: 'scene-1',
			characterId: EVELYN
		}),
		createTransition({ id: 'trn-1', text: 'CUT TO:', position: at(), sceneId: 'scene-1' }),

		createSceneHeading({
			id: 'sh-2',
			text: 'EXT. RESERVOIR - NIGHT',
			position: at(),
			sceneId: 'scene-2',
			metadata: { interiorExterior: 'EXT.', location: 'RESERVOIR', timeOfDay: 'NIGHT' }
		}),
		createShot({ id: 'sht-1', text: 'ANGLE ON THE WATER', position: at(), sceneId: 'scene-2' }),
		createAction({
			id: 'act-2',
			text: 'She storms out. The Board will hear about this before morning.',
			position: at(),
			sceneId: 'scene-2'
		}),
		createDialogue({
			id: 'dlg-4',
			text: "He's pulling my leg. Fuck off.",
			position: at(),
			sceneId: 'scene-2',
			characterId: GITTES
		}),
		createDialogue({
			id: 'dlg-5',
			text: 'Gimme a break, pal.',
			position: at(),
			sceneId: 'scene-2',
			characterId: GITTES
		}),
		createTransition({ id: 'trn-2', text: 'CUT TO:', position: at(), sceneId: 'scene-2' }),

		createSceneHeading({
			id: 'sh-3',
			text: "INT. GITTES' OFFICE - NIGHT",
			position: at(),
			sceneId: 'scene-3',
			metadata: { interiorExterior: 'INT.', location: "GITTES' OFFICE", timeOfDay: 'NIGHT' }
		}),
		createAction({
			id: 'act-3',
			text: 'Quiet. Rain on the glass.',
			position: at(),
			sceneId: 'scene-3'
		})
	];

	return createScriptDocument({ id: 'doc-test', title: 'Chinatown', elements, language: 'en' });
}
