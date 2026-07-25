import {
	createAction,
	createCharacterCue,
	createDialogue,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createTitlePageField,
	createTransition
} from './factories';
import type { ScreenplayElement, ScriptDocument } from './types';

const TS = '2026-01-01T00:00:00.000Z';
const SCENE_ID = 'scene-1';
const MAYA_ID = 'char-maya';

export const emptyDocument: ScriptDocument = createScriptDocument({
	id: 'doc-empty',
	projectId: 'proj-1',
	title: 'Empty Document',
	createdAt: TS,
	updatedAt: TS
});

export const shortScreenplay: ScriptDocument = createScriptDocument({
	id: 'doc-short',
	projectId: 'proj-1',
	title: 'The Last Broadcast',
	createdAt: TS,
	updatedAt: TS,
	metadata: { author: 'Maya Okonkwo', draftDate: '2026-01-01' },
	elements: [
		createTitlePageField({
			id: 'el-title',
			position: 0,
			text: 'THE LAST BROADCAST',
			createdAt: TS,
			metadata: { field: 'title' }
		}),
		createSceneHeading({
			id: 'el-scene-1',
			position: 1,
			sceneId: SCENE_ID,
			text: 'INT. RADIO STATION - NIGHT',
			createdAt: TS,
			metadata: {
				interiorExterior: 'INT.',
				location: 'RADIO STATION',
				timeOfDay: 'NIGHT',
				sceneNumber: '1'
			}
		}),
		createAction({
			id: 'el-action-1',
			position: 2,
			sceneId: SCENE_ID,
			text: 'Static hisses from a dead console. MAYA leans into the mic.',
			createdAt: TS
		}),
		createCharacterCue({
			id: 'el-character-1',
			position: 3,
			sceneId: SCENE_ID,
			characterId: MAYA_ID,
			createdAt: TS,
			metadata: { name: 'MAYA' }
		}),
		createParenthetical({
			id: 'el-paren-1',
			position: 4,
			sceneId: SCENE_ID,
			characterId: MAYA_ID,
			text: 'whispering',
			createdAt: TS
		}),
		createDialogue({
			id: 'el-dialogue-1',
			position: 5,
			sceneId: SCENE_ID,
			characterId: MAYA_ID,
			text: 'If anyone can hear this, we are still on the air.',
			createdAt: TS
		}),
		createTransition({
			id: 'el-transition-1',
			position: 6,
			sceneId: SCENE_ID,
			text: 'CUT TO:',
			createdAt: TS
		})
	]
});

export const dualDialogueDocument: ScriptDocument = createScriptDocument({
	id: 'doc-dual',
	projectId: 'proj-1',
	title: 'Dual Dialogue',
	createdAt: TS,
	updatedAt: TS,
	elements: [
		createSceneHeading({
			id: 'el-dd-scene',
			position: 0,
			sceneId: 'scene-dd',
			text: 'EXT. ROOFTOP - DAY',
			createdAt: TS,
			metadata: { interiorExterior: 'EXT.', location: 'ROOFTOP', timeOfDay: 'DAY' }
		}),
		createCharacterCue({
			id: 'el-dd-char-a',
			position: 1,
			sceneId: 'scene-dd',
			characterId: 'char-a',
			createdAt: TS,
			metadata: { name: 'ADA' }
		}),
		createDialogue({
			id: 'el-dd-dialogue-a',
			position: 2,
			sceneId: 'scene-dd',
			characterId: 'char-a',
			text: 'We jump on three.',
			createdAt: TS,
			metadata: { dualDialogueGroupId: 'dd-1' }
		}),
		createCharacterCue({
			id: 'el-dd-char-b',
			position: 3,
			sceneId: 'scene-dd',
			characterId: 'char-b',
			createdAt: TS,
			metadata: { name: 'BEN' }
		}),
		createDialogue({
			id: 'el-dd-dialogue-b',
			position: 4,
			sceneId: 'scene-dd',
			characterId: 'char-b',
			text: 'We are not jumping.',
			createdAt: TS,
			metadata: { dualDialogueGroupId: 'dd-1' }
		})
	]
});

export const rtlDocument: ScriptDocument = createScriptDocument({
	id: 'doc-rtl',
	projectId: 'proj-1',
	title: 'ليلة القاهرة',
	language: 'ar',
	direction: 'rtl',
	createdAt: TS,
	updatedAt: TS,
	elements: [
		createSceneHeading({
			id: 'el-rtl-scene',
			position: 0,
			sceneId: 'scene-rtl',
			text: 'داخلي. مقهى - ليل',
			createdAt: TS,
			metadata: { interiorExterior: 'INT.', location: 'مقهى', timeOfDay: 'ليل' }
		}),
		createAction({
			id: 'el-rtl-action',
			position: 1,
			sceneId: 'scene-rtl',
			text: 'يجلس رجل وحيد قرب النافذة.',
			createdAt: TS,
			formatting: { alignment: 'right' }
		})
	]
});

const EXPORT_CHARACTER_NAMES = [
	'MAYA',
	'DANIEL',
	'ADA',
	'BEN',
	'CORA',
	'DEV',
	'ELI',
	'FAYE',
	'GUS',
	'HANA',
	'IVAN',
	'JUNE'
] as const;

const EXPORT_LOCATIONS = [
	'ARCHIVE',
	'RIVER ROAD',
	'CONTROL ROOM',
	'ROOFTOP',
	'SERVICE TUNNEL',
	'EMPTY THEATER'
] as const;

const EXPORT_TRANSITIONS = ['CUT TO:', 'SMASH CUT TO:', 'MATCH CUT TO:', 'FADE OUT.'] as const;

function fixtureId(prefix: string, index: number): string {
	return `${prefix}-${String(index).padStart(3, '0')}`;
}

/**
 * A deterministic, production-shaped screenplay used to catch export regressions.
 * It deliberately includes enough variety to exercise every paginated writing column,
 * action splitting, and generated dialogue continuations.
 */
export function createLongExportScreenplay(sceneCount = 36): ScriptDocument {
	const elements: ScreenplayElement[] = [];
	let position = 0;
	const add = (element: ScreenplayElement) => {
		elements.push(element);
		position += 1;
	};

	add(
		createTitlePageField({
			id: 'export-title',
			position,
			text: 'THE VIOLET SIGNAL',
			createdAt: TS,
			metadata: { field: 'title' }
		})
	);
	add(
		createTitlePageField({
			id: 'export-author',
			position,
			text: 'A CADENCE EXPORT FIXTURE',
			createdAt: TS,
			metadata: { field: 'author' }
		})
	);

	for (let sceneNumber = 1; sceneNumber <= sceneCount; sceneNumber += 1) {
		const sceneId = fixtureId('export-scene', sceneNumber);
		const primaryIndex = (sceneNumber - 1) % EXPORT_CHARACTER_NAMES.length;
		const secondaryIndex = (primaryIndex + 5) % EXPORT_CHARACTER_NAMES.length;
		const primaryName = EXPORT_CHARACTER_NAMES[primaryIndex];
		const secondaryName = EXPORT_CHARACTER_NAMES[secondaryIndex];
		const primaryId = `export-character-${primaryName.toLowerCase()}`;
		const secondaryId = `export-character-${secondaryName.toLowerCase()}`;
		const location = EXPORT_LOCATIONS[(sceneNumber - 1) % EXPORT_LOCATIONS.length];
		const interiorExterior = sceneNumber % 2 === 0 ? 'EXT.' : 'INT.';
		const timeOfDay = sceneNumber % 3 === 0 ? 'DAWN' : sceneNumber % 2 === 0 ? 'DAY' : 'NIGHT';

		add(
			createSceneHeading({
				id: fixtureId('export-heading', sceneNumber),
				position,
				sceneId,
				text: `${interiorExterior} ${location} - ${timeOfDay}`,
				createdAt: TS,
				metadata: {
					interiorExterior,
					location,
					timeOfDay,
					sceneNumber: String(sceneNumber)
				}
			})
		);

		const actionText =
			sceneNumber === 8
				? Array.from(
						{ length: 130 },
						(_, line) =>
							`SCENE 008 LONG ACTION ${String(line + 1).padStart(3, '0')}: The signal crosses the dark room without losing a frame.`
					).join('\n')
				: `SCENE ${String(sceneNumber).padStart(3, '0')} ACTION: A violet status light wakes as the team enters ${location}.\nEvery monitor records the same impossible timestamp.`;
		add(
			createAction({
				id: fixtureId('export-action', sceneNumber),
				position,
				sceneId,
				text: actionText,
				createdAt: TS
			})
		);

		add(
			createCharacterCue({
				id: fixtureId('export-primary-cue', sceneNumber),
				position,
				sceneId,
				characterId: primaryId,
				text: primaryName,
				createdAt: TS,
				metadata: { name: primaryName }
			})
		);
		add(
			createParenthetical({
				id: fixtureId('export-parenthetical', sceneNumber),
				position,
				sceneId,
				characterId: primaryId,
				text: sceneNumber % 2 === 0 ? 'into the recorder' : 'under their breath',
				createdAt: TS
			})
		);

		const primaryDialogue =
			sceneNumber === 19
				? Array.from(
						{ length: 84 },
						(_, line) =>
							`SCENE 019 DIALOGUE ${String(line + 1).padStart(3, '0')}: Keep this transmission in order.`
					).join('\n')
				: `SCENE ${String(sceneNumber).padStart(3, '0')} DIALOGUE A: Mark the first pulse.\nSCENE ${String(sceneNumber).padStart(3, '0')} DIALOGUE B: Mark the answer that follows.`;
		add(
			createDialogue({
				id: fixtureId('export-primary-dialogue', sceneNumber),
				position,
				sceneId,
				characterId: primaryId,
				text: primaryDialogue,
				createdAt: TS
			})
		);

		add(
			createCharacterCue({
				id: fixtureId('export-secondary-cue', sceneNumber),
				position,
				sceneId,
				characterId: secondaryId,
				text: secondaryName,
				createdAt: TS,
				metadata: { name: secondaryName }
			})
		);
		add(
			createDialogue({
				id: fixtureId('export-secondary-dialogue', sceneNumber),
				position,
				sceneId,
				characterId: secondaryId,
				text: `SCENE ${String(sceneNumber).padStart(3, '0')} RESPONSE: Logged, verified, and ready for the next scene.`,
				createdAt: TS
			})
		);
		add(
			createTransition({
				id: fixtureId('export-transition', sceneNumber),
				position,
				sceneId,
				text: EXPORT_TRANSITIONS[(sceneNumber - 1) % EXPORT_TRANSITIONS.length],
				createdAt: TS
			})
		);
	}

	return createScriptDocument({
		id: 'doc-long-export',
		projectId: 'proj-export-regression',
		title: 'The Violet Signal',
		createdAt: TS,
		updatedAt: TS,
		metadata: { author: 'Cadence Export Fixture', draftDate: '2026-01-01' },
		elements
	});
}

/** Build an exact number of non-empty script pages without relying on estimated wrapping. */
export function createPagedExportScreenplay(pageCount = 101): ScriptDocument {
	if (!Number.isInteger(pageCount) || pageCount < 1) {
		throw new RangeError('pageCount must be a positive integer.');
	}
	const elements: ScreenplayElement[] = [];
	let position = 0;
	for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
		elements.push(
			createAction({
				id: fixtureId('export-page', pageNumber),
				position,
				text: `PAGE ${String(pageNumber).padStart(3, '0')} EXPORT SENTINEL.`,
				createdAt: TS
			})
		);
		position += 1;
		if (pageNumber < pageCount) {
			elements.push(
				createPageBreak({
					id: fixtureId('export-break', pageNumber),
					position,
					createdAt: TS
				})
			);
			position += 1;
		}
	}
	return createScriptDocument({
		id: `doc-${pageCount}-page-export`,
		projectId: 'proj-export-regression',
		title: `${pageCount} Page Export`,
		createdAt: TS,
		updatedAt: TS,
		elements
	});
}

export const longExportScreenplay = createLongExportScreenplay();
