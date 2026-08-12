import {
	createAction,
	createActBreak,
	createCentered,
	createCharacterCue,
	createDialogue,
	createLyrics,
	createNote,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createSection,
	createShot,
	createTitlePageField,
	createTransition
} from './factories';
import type { ScreenplayElement, ScriptDocument } from './types';

const FIXTURE_TIMESTAMP = '2026-07-01T12:00:00.000Z';

export const PERFORMANCE_FIXTURE_SCENE_COUNT = 80;
export const PERFORMANCE_FIXTURE_CHARACTER_COUNT = 30;
export const PERFORMANCE_FIXTURE_SCRIPT_PAGE_COUNT = 122;

export const PERFORMANCE_FIXTURE_CHARACTER_NAMES = [
	'AMARA',
	'BENNETT',
	'CHEN',
	'DARIA',
	'ELIAS',
	'FARAH',
	'GABRIEL',
	'HANA',
	'INDIRA',
	'JONAS',
	'KAI',
	'LEÏLA',
	'MATEO',
	'NOOR',
	'OMAR',
	'PRIYA',
	'QUINN',
	'RAFAEL',
	'SØREN',
	'TALA',
	'UMA',
	'VIKTOR',
	'WREN',
	'XAVIER',
	'YARA',
	'ZHOU',
	'AKIKO',
	'BASHIR',
	'CELINE',
	'DAVID'
] as const;

const LOCATIONS = [
	'CENTRAL ARCHIVE',
	'OBSERVATION DECK',
	'OLD TRAM DEPOT',
	'RIVER CONTROL ROOM',
	'مقهى النيل',
	'תחנת הרכבת',
	'CAFÉ DES ÉTOILES',
	'地下研究室',
	'ROOFTOP GARDEN',
	'FERRY TERMINAL',
	'EMERGENCY STAIRWELL',
	'MOUNTAIN RELAY',
	'CITY NEWSROOM',
	'WEST SERVICE TUNNEL',
	'QUIET APARTMENT',
	'EMPTY THEATER'
] as const;

const TIME_OF_DAY = ['DAY', 'NIGHT', 'DAWN', 'DUSK', 'CONTINUOUS', 'MOMENTS LATER'] as const;
const CARD_STATUSES = ['idea', 'draft', 'revised', 'complete'] as const;
const REVISION_COLORS = ['blue', 'pink', 'yellow', 'green'] as const;
const TRANSITIONS = ['CUT TO:', 'SMASH CUT TO:', 'MATCH CUT TO:', 'FADE OUT.'] as const;
const ACT_BREAKS = new Map([
	[1, { number: 1, label: 'ACT ONE' }],
	[28, { number: 2, label: 'ACT TWO' }],
	[55, { number: 3, label: 'ACT THREE' }]
]);
const SHOTS = new Map([
	[12, 'THE RELAY DISPLAY'],
	[40, 'THE FLOODED PLATFORM'],
	[68, 'THE FINAL COUNTER']
]);
const DUAL_DIALOGUE_SCENE = 32;

function fixtureId(kind: string, number: number, suffix?: string): string {
	const serial = String(number).padStart(3, '0');
	return `performance-${kind}-${serial}${suffix ? `-${suffix}` : ''}`;
}

function multilingualAction(sceneNumber: number, location: string): string {
	const sentinel =
		sceneNumber === 12
			? 'على الشاشة: الإشارة ما زالت حيّة، والوقت يتحرك إلى الخلف.'
			: sceneNumber === 28
				? 'על הצג: האות נשאר יציב בזמן שהשעון רץ לאחור.'
				: sceneNumber === 44
					? '東京の雨が窓を打つ。測定値はゼロのまま変わらない。'
					: sceneNumber === 60
						? 'The café sign reads “RÉOUVERT” while a violet pulse crosses the glass. 🎬'
						: 'A violet pulse crosses every monitor without losing a frame.';

	return [
		`SCENE ${String(sceneNumber).padStart(3, '0')}. ${location} holds its breath as the relay wakes.`,
		`A technician marks channel ${String((sceneNumber % 9) + 1).padStart(2, '0')}; the same impossible timestamp returns.`,
		sentinel
	].join('\n');
}

function fixtureDialogue(sceneNumber: number, speaker: string): string {
	if (sceneNumber === 17) {
		return Array.from({ length: 72 }, (_, lineIndex) => {
			const line = String(lineIndex + 1).padStart(2, '0');
			return `Transmission ${line} remains in sequence.`;
		}).join('\n');
	}

	if (sceneNumber === 24) {
		return 'اسمعني جيدًا. هذه ليست رسالة من الماضي؛ إنها تحذير من الغد.';
	}

	if (sceneNumber === 48) {
		return 'תקשיבו היטב. האות אינו הד; הוא מגיע מהבוקר הבא.';
	}

	return `${speaker} confirms the first pulse, then names the detail everyone else missed. The recording must survive the next handoff.`;
}

/**
 * Build a deterministic production-scale screenplay for regression and timing tests.
 *
 * Forty scenes deliberately span two manual script pages and forty span one.
 * Scene 17 adds a naturally paginated dialogue continuation, so the result stays
 * close to 120 script pages while exercising MORE and CONT'D generation.
 */
export function createPerformanceScreenplayFixture(): ScriptDocument {
	const elements: ScreenplayElement[] = [];
	let position = 0;
	const add = (element: ScreenplayElement): void => {
		elements.push(element);
		position += 1;
	};

	add(
		createTitlePageField({
			id: 'performance-title',
			position,
			text: 'THE LONG SIGNAL',
			createdAt: FIXTURE_TIMESTAMP,
			updatedAt: FIXTURE_TIMESTAMP,
			metadata: { field: 'title' }
		})
	);
	add(
		createTitlePageField({
			id: 'performance-author',
			position,
			text: 'Cadence Regression Fixture',
			createdAt: FIXTURE_TIMESTAMP,
			updatedAt: FIXTURE_TIMESTAMP,
			metadata: { field: 'author' }
		})
	);

	for (let sceneNumber = 1; sceneNumber <= PERFORMANCE_FIXTURE_SCENE_COUNT; sceneNumber += 1) {
		const sceneId = fixtureId('scene', sceneNumber);
		const actBreak = ACT_BREAKS.get(sceneNumber);
		const location = LOCATIONS[(sceneNumber - 1) % LOCATIONS.length];
		const interiorExterior = sceneNumber % 3 === 0 ? 'EXT.' : 'INT.';
		const timeOfDay = TIME_OF_DAY[(sceneNumber - 1) % TIME_OF_DAY.length];
		const primaryIndex = (sceneNumber - 1) % PERFORMANCE_FIXTURE_CHARACTER_NAMES.length;
		const secondaryIndex = (sceneNumber + 10) % PERFORMANCE_FIXTURE_CHARACTER_NAMES.length;
		const primary = PERFORMANCE_FIXTURE_CHARACTER_NAMES[primaryIndex];
		const secondary = PERFORMANCE_FIXTURE_CHARACTER_NAMES[secondaryIndex];
		const primaryId = `performance-character-${primaryIndex + 1}`;
		const secondaryId = `performance-character-${secondaryIndex + 1}`;
		const revisionColor = REVISION_COLORS[(sceneNumber - 1) % REVISION_COLORS.length];
		const dualDialogueGroupId =
			sceneNumber === DUAL_DIALOGUE_SCENE ? fixtureId('dual-dialogue', DUAL_DIALOGUE_SCENE) : null;

		if (actBreak) {
			add(
				createActBreak({
					id: fixtureId('act-break', actBreak.number),
					position,
					text: actBreak.label,
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP,
					metadata: { actNumber: actBreak.number, label: actBreak.label }
				})
			);
		}

		add(
			createSceneHeading({
				id: fixtureId('heading', sceneNumber),
				position,
				sceneId,
				text: `${interiorExterior} ${location} - ${timeOfDay}`,
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				metadata: {
					interiorExterior,
					location,
					timeOfDay,
					sceneNumber: String(sceneNumber),
					sceneNumberLocked: sceneNumber % 5 === 0,
					summary: `The relay moves to ${location}; ${primary} and ${secondary} test its next consequence.`,
					status: sceneNumber % 4 === 0 ? 'complete' : 'draft',
					cardStatus: CARD_STATUSES[(sceneNumber - 1) % CARD_STATUSES.length]
				}
			})
		);
		add(
			createAction({
				id: fixtureId('action', sceneNumber),
				position,
				sceneId,
				text: multilingualAction(sceneNumber, location),
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				revision: (sceneNumber % 4) + 1,
				formatting: { revisionColor }
			})
		);
		const shot = SHOTS.get(sceneNumber);
		if (shot) {
			add(
				createShot({
					id: fixtureId('shot', sceneNumber),
					position,
					sceneId,
					text: shot,
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP
				})
			);
		}
		/*
		 * The three newest element types, so the fixture keeps covering the whole
		 * model. Seeded sparsely, on a few scenes rather than every one, because
		 * they are punctuation in a screenplay rather than its body.
		 */
		if (sceneNumber % 17 === 0) {
			add(
				createSection({
					id: fixtureId('section', sceneNumber),
					position,
					sceneId,
					text: `SEQUENCE ${Math.ceil(sceneNumber / 17)}`,
					metadata: { depth: 1 },
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP
				})
			);
		}
		if (sceneNumber % 23 === 0) {
			add(
				createCentered({
					id: fixtureId('centered', sceneNumber),
					position,
					sceneId,
					text: 'THE END OF THE FIRST MOVEMENT',
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP
				})
			);
			add(
				createLyrics({
					id: fixtureId('lyrics', sceneNumber),
					position,
					sceneId,
					text: 'And the river keeps its counsel\nAnd the morning keeps its light',
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP
				})
			);
		}
		add(
			createNote({
				id: fixtureId('note', sceneNumber, 'production'),
				position,
				sceneId,
				text: `Production note ${sceneNumber}: track the relay prop, screen insert, and location continuity.`,
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				metadata: { noteKind: 'production' }
			})
		);

		if (sceneNumber % 2 === 1) {
			add(
				createPageBreak({
					id: fixtureId('page-break', sceneNumber, 'continuation'),
					position,
					sceneId,
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP,
					metadata: { manual: true }
				})
			);
		}

		add(
			createCharacterCue({
				id: fixtureId('cue', sceneNumber, 'primary'),
				position,
				sceneId,
				characterId: primaryId,
				text: primary,
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				metadata: {
					name: primary,
					extension: sceneNumber % 10 === 0 ? 'V.O.' : null
				}
			})
		);
		add(
			createParenthetical({
				id: fixtureId('parenthetical', sceneNumber),
				position,
				sceneId,
				characterId: primaryId,
				text: sceneNumber % 2 === 0 ? 'into the recorder' : 'quietly, without looking up',
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP
			})
		);
		add(
			createDialogue({
				id: fixtureId('dialogue', sceneNumber, 'primary'),
				position,
				sceneId,
				characterId: primaryId,
				text: fixtureDialogue(sceneNumber, primary),
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				revision: (sceneNumber % 3) + 1,
				formatting: { revisionColor },
				metadata: {
					continuation: sceneNumber === 17,
					dualDialogueGroupId
				}
			})
		);
		add(
			createCharacterCue({
				id: fixtureId('cue', sceneNumber, 'secondary'),
				position,
				sceneId,
				characterId: secondaryId,
				text: secondary,
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				metadata: { name: secondary }
			})
		);
		add(
			createDialogue({
				id: fixtureId('dialogue', sceneNumber, 'secondary'),
				position,
				sceneId,
				characterId: secondaryId,
				text: `Scene ${sceneNumber} is logged. ${secondary} marks the next route and keeps the team moving.`,
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				metadata: { dualDialogueGroupId }
			})
		);
		add(
			createNote({
				id: fixtureId('note', sceneNumber, 'revision'),
				position,
				sceneId,
				text: `Revision note ${sceneNumber}: preserve the cause-and-effect handoff into the next scene.`,
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP,
				metadata: { noteKind: sceneNumber % 3 === 0 ? 'revision' : 'general' }
			})
		);
		add(
			createTransition({
				id: fixtureId('transition', sceneNumber),
				position,
				sceneId,
				text: TRANSITIONS[(sceneNumber - 1) % TRANSITIONS.length],
				createdAt: FIXTURE_TIMESTAMP,
				updatedAt: FIXTURE_TIMESTAMP
			})
		);

		if (sceneNumber < PERFORMANCE_FIXTURE_SCENE_COUNT) {
			add(
				createPageBreak({
					id: fixtureId('page-break', sceneNumber, 'next-scene'),
					position,
					sceneId,
					createdAt: FIXTURE_TIMESTAMP,
					updatedAt: FIXTURE_TIMESTAMP,
					metadata: { manual: true }
				})
			);
		}
	}

	return createScriptDocument({
		id: 'performance-document-120-pages',
		projectId: 'performance-project',
		title: 'The Long Signal',
		createdAt: FIXTURE_TIMESTAMP,
		updatedAt: FIXTURE_TIMESTAMP,
		language: 'en',
		direction: 'ltr',
		metadata: {
			author: 'Cadence Regression Fixture',
			draftDate: '2026-07-01',
			estimatedRuntimeMinutes: PERFORMANCE_FIXTURE_SCRIPT_PAGE_COUNT,
			pageCount: PERFORMANCE_FIXTURE_SCRIPT_PAGE_COUNT
		},
		elements
	});
}

export const performanceScreenplayFixture = createPerformanceScreenplayFixture();
