import {
	createAction,
	createCharacterCue,
	createDialogue,
	createSceneHeading,
	createScriptDocument
} from '$lib/screenplay/factories';
import type { CadenceArchiveBundleInput } from './schemas';

export const TEST_TIMESTAMP = '2026-07-20T12:00:00.000Z';
const EARLIER_TIMESTAMP = '2026-07-19T12:00:00.000Z';

export function createCadenceTestBundle(): CadenceArchiveBundleInput {
	const screenplay = {
		...createScriptDocument({
			id: 'document-1',
			projectId: 'project-1',
			title: 'Violet Night',
			createdAt: TEST_TIMESTAMP,
			updatedAt: TEST_TIMESTAMP,
			direction: 'rtl',
			language: 'ar',
			metadata: { author: 'ليلى أحمد' },
			elements: [
				createSceneHeading({
					id: 'heading-1',
					position: 0,
					sceneId: 'scene-1',
					text: 'INT. القاهرة - NIGHT',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP,
					metadata: {
						interiorExterior: 'INT.',
						location: 'القاهرة',
						timeOfDay: 'NIGHT',
						summary: 'A Unicode scene.',
						cardStatus: 'revised'
					}
				}),
				createAction({
					id: 'action-1',
					position: 1,
					sceneId: 'scene-1',
					text: 'المطر يهطل فوق المدينة. 🌧️',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP
				}),
				createCharacterCue({
					id: 'cue-1',
					position: 2,
					sceneId: 'scene-1',
					characterId: 'character-1',
					text: 'MAYA',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP,
					metadata: { name: 'MAYA' }
				}),
				createDialogue({
					id: 'dialogue-1',
					position: 3,
					sceneId: 'scene-1',
					characterId: 'character-1',
					text: 'نبدأ الآن.',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP,
					metadata: { dualDialogueGroupId: 'dual-1' }
				})
			]
		}),
		schemaVersion: 1 as const
	};
	const historical = {
		...createScriptDocument({
			...screenplay,
			id: screenplay.id,
			projectId: screenplay.projectId,
			title: screenplay.title,
			createdAt: screenplay.createdAt,
			updatedAt: EARLIER_TIMESTAMP,
			revision: 2,
			elements: [
				...screenplay.elements,
				createAction({
					id: 'historical-only',
					position: 4,
					sceneId: 'scene-1',
					text: 'Earlier ending.',
					createdAt: EARLIER_TIMESTAMP,
					updatedAt: EARLIER_TIMESTAMP
				})
			]
		}),
		schemaVersion: 1 as const
	};

	return {
		manifest: {
			format: 'cadence-project',
			formatVersion: 1,
			applicationVersion: '0.0.1',
			projectId: 'project-1',
			projectType: 'screenplay',
			projectFormat: 'feature',
			projectStatus: 'in-revision',
			title: 'Violet Night',
			author: 'ليلى أحمد',
			createdAt: EARLIER_TIMESTAMP,
			updatedAt: TEST_TIMESTAMP,
			exportedAt: TEST_TIMESTAMP,
			assets: []
		},
		screenplay,
		entities: {
			schemaVersion: 1,
			projectNote: {
				id: 'note-1',
				projectId: 'project-1',
				body: 'Remember the violet umbrella.',
				updatedAt: TEST_TIMESTAMP
			},
			comments: [
				{
					id: 'comment-root',
					projectId: 'project-1',
					documentId: 'document-1',
					sceneId: 'scene-1',
					elementId: 'action-1',
					rangeStart: 0,
					rangeEnd: 5,
					body: 'Keep this image.',
					authorId: 'local-author',
					authorName: 'A. Writer',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP,
					status: 'open',
					resolvedAt: null,
					threadId: 'comment-root',
					parentId: null,
					version: 1
				},
				{
					id: 'comment-reply',
					projectId: 'project-1',
					documentId: 'document-1',
					sceneId: 'scene-1',
					elementId: 'action-1',
					rangeStart: 0,
					rangeEnd: 5,
					body: 'Agreed.',
					authorId: 'local-author',
					authorName: 'A. Writer',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP,
					status: 'open',
					resolvedAt: null,
					threadId: 'comment-root',
					parentId: 'comment-root',
					version: 1
				}
			],
			characters: [
				{
					id: 'character-1',
					canonicalName: 'MAYA',
					aliases: ['M'],
					description: 'The lead.',
					age: null,
					personalityNotes: null,
					relationships: [{ characterId: 'character-1', relationship: 'Self' }],
					firstAppearanceSceneId: 'scene-1',
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP
				}
			],
			locations: [
				{
					id: 'location-1',
					name: 'القاهرة',
					description: null,
					usage: 'interior',
					notes: null,
					createdAt: TEST_TIMESTAMP,
					updatedAt: TEST_TIMESTAMP
				}
			]
		},
		workspace: {
			schemaVersion: 1,
			writingMode: 'cards',
			activeSceneId: 'scene-1',
			activeElementId: 'action-1',
			cursor: { elementId: 'action-1', offset: 4 },
			zoom: 1.1,
			inspectorOpen: true,
			activeInspector: 'outline',
			sidebarCollapsed: false,
			cardSegments: [{ sceneId: 'scene-1', breakBeforeElementIds: ['dialogue-1'] }],
			cardDetailsOpen: true,
			cardNavigatorOpen: true,
			boundScrollTop: 240.5,
			cardScrollTop: 480,
			collapsedSceneIds: ['scene-1']
		},
		history: {
			schemaVersion: 1,
			snapshots: [
				{
					id: 'snapshot-1',
					documentId: 'document-1',
					projectId: 'project-1',
					revision: historical.revision,
					kind: 'manual',
					label: 'First draft',
					revisionColor: 'blue',
					createdAt: EARLIER_TIMESTAMP,
					wordCount: 12,
					pageCount: 1,
					document: historical
				}
			],
			writingSessions: [
				{
					id: 'session-1',
					projectId: 'project-1',
					startedAt: EARLIER_TIMESTAMP,
					endedAt: TEST_TIMESTAMP,
					activeMs: 30_000,
					wordsAdded: 12,
					wordsRemoved: 0,
					scenesEdited: 1
				}
			]
		}
	};
}
