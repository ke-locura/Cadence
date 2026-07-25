import { describe, expect, it, vi } from 'vitest';
import {
	createAction,
	createCharacterCue,
	createSceneHeading,
	createScriptDocument,
	type ScriptDocument
} from '$lib/screenplay';
import {
	SceneDraftError,
	createLocalSceneDraftProvider,
	createSceneDraftService,
	type SceneDraftProvider
} from './index';

const TS = '2026-07-23T10:00:00.000Z';

function screenplay(
	options: {
		complete?: boolean;
		whatHappens?: string | null;
		keyTakeaways?: string[];
		cardNotes?: string | null;
		plannedCharacters?: string[];
	} = {}
): ScriptDocument {
	return createScriptDocument({
		id: 'document-1',
		projectId: 'project-1',
		title: 'Night Letter',
		createdAt: TS,
		updatedAt: TS,
		metadata: {
			drafting: {
				storyContext: 'Maya is deciding whether to leave the city before sunrise.',
				styleSamples: [
					{
						id: 'approved-sample',
						label: 'Quiet confrontation',
						fountain: 'INT. KITCHEN - NIGHT\n\nMaya closes the drawer.',
						approved: true
					},
					{
						id: 'unapproved-sample',
						label: 'Unused sample',
						fountain: 'EXT. STREET - DAY\n\nA bus passes.',
						approved: false
					}
				]
			}
		},
		elements: [
			createSceneHeading({
				id: 'previous-heading',
				sceneId: 'previous-scene',
				position: 0,
				createdAt: TS,
				text: 'INT. KITCHEN - NIGHT',
				metadata: {
					summary: 'Maya hides the letter.',
					keyTakeaways: ['She does not trust Jonah.'],
					cardStatus: 'complete'
				}
			}),
			createAction({
				id: 'previous-action',
				sceneId: 'previous-scene',
				position: 1,
				createdAt: TS,
				text: 'Maya slips the letter beneath a loose tile.'
			}),
			createCharacterCue({
				id: 'maya-cue',
				sceneId: 'previous-scene',
				characterId: 'maya',
				position: 2,
				createdAt: TS,
				text: 'MAYA',
				metadata: { name: 'MAYA' }
			}),
			createSceneHeading({
				id: 'target-heading',
				sceneId: 'target-scene',
				position: 3,
				createdAt: TS,
				text: 'EXT. BUS DEPOT - DAWN',
				metadata: {
					summary:
						options.whatHappens === undefined
							? 'Maya opens the letter while the first bus idles.'
							: options.whatHappens,
					keyTakeaways: [...(options.keyTakeaways ?? ['Leaving is not the same as escaping.'])],
					cardNotes:
						options.cardNotes === undefined
							? 'Does Maya still have the station key?'
							: options.cardNotes,
					plannedCharacters: [...(options.plannedCharacters ?? ['MAYA'])],
					cardStatus: options.complete === false ? 'revised' : 'complete'
				}
			}),
			createAction({
				id: 'target-placeholder',
				sceneId: 'target-scene',
				position: 4,
				createdAt: TS,
				text: ''
			}),
			createSceneHeading({
				id: 'next-heading',
				sceneId: 'next-scene',
				position: 5,
				createdAt: TS,
				text: 'INT. CITY BUS - MORNING',
				metadata: {
					summary: 'The bus leaves without Maya.',
					keyTakeaways: ['Jonah notices the empty seat.'],
					cardStatus: 'complete'
				}
			}),
			createAction({
				id: 'next-action',
				sceneId: 'next-scene',
				position: 6,
				createdAt: TS,
				text: 'The doors fold shut on an empty seat.'
			})
		]
	});
}

function providerReturning(result: unknown): SceneDraftProvider & {
	prepare: ReturnType<typeof vi.fn>;
} {
	return {
		prepare: vi.fn().mockResolvedValue(result)
	};
}

describe('createSceneDraftService', () => {
	it('passes complete outline and continuity context while excluding unapproved style samples', async () => {
		const provider = providerReturning({
			fountain:
				'EXT. BUS DEPOT - DAWN\n\nMaya opens the letter beside the idling bus.\n\nMAYA\nNot yet.',
			warnings: ['The departure time may need checking.'],
			continuityQuestions: ['Does Maya still have the station key?']
		});
		const source = screenplay();
		const before = JSON.stringify(source);
		const preview = await createSceneDraftService(provider).prepare(source, 'target-scene', {
			attempt: 2,
			characterContext: [
				{
					name: 'Maya',
					description: 'Careful and observant.',
					storyContext: 'She carries the hidden letter.'
				}
			]
		});

		expect(provider.prepare).toHaveBeenCalledOnce();
		const request = provider.prepare.mock.calls[0]?.[0];
		expect(request).toMatchObject({
			attempt: 2,
			context: {
				sceneId: 'target-scene',
				slugline: 'EXT. BUS DEPOT - DAWN',
				whatHappens: 'Maya opens the letter while the first bus idles.',
				keyTakeaways: ['Leaving is not the same as escaping.'],
				notes: 'Does Maya still have the station key?',
				storyContext: 'Maya is deciding whether to leave the city before sunrise.',
				targetPages: { minimum: 0.5, maximum: 1.5 }
			}
		});
		expect(request.context.adjacentScenes.previous).toMatchObject({
			sceneId: 'previous-scene',
			slugline: 'INT. KITCHEN - NIGHT',
			whatHappens: 'Maya hides the letter.'
		});
		expect(request.context.adjacentScenes.next).toMatchObject({
			sceneId: 'next-scene',
			slugline: 'INT. CITY BUS - MORNING',
			whatHappens: 'The bus leaves without Maya.'
		});
		expect(request.context.characters).toContainEqual({
			name: 'MAYA',
			description: 'Careful and observant.',
			storyContext: 'She carries the hidden letter.'
		});
		expect(request.context.styleSamples).toEqual([
			{
				id: 'approved-sample',
				label: 'Quiet confrontation',
				fountain: 'INT. KITCHEN - NIGHT\n\nMaya closes the drawer.'
			}
		]);
		expect(preview).toMatchObject({
			sceneId: 'target-scene',
			sourceRevision: source.revision,
			slugline: 'EXT. BUS DEPOT - DAWN',
			continuityQuestions: ['Does Maya still have the station key?']
		});
		expect(preview.warnings).toContain('The departure time may need checking.');
		expect(preview.warnings).toContain(
			'This draft is shorter than the usual half-page target. Review whether the scene needs another visible beat.'
		);
		expect(preview.sourceFingerprint).toMatch(/^scene-v1:/u);
		expect(preview.bodyElements.map((element) => element.type)).toEqual([
			'action',
			'character',
			'dialogue'
		]);
		expect(JSON.stringify(source)).toBe(before);
		expect(source.elements.some((element) => element.text.includes('departure time'))).toBe(false);
	});

	it('requires a deliberate completed-card request before calling a provider', async () => {
		const provider = providerReturning({
			fountain: 'EXT. BUS DEPOT - DAWN\n\nA bus idles.'
		});
		const service = createSceneDraftService(provider);

		await expect(
			service.prepare(screenplay({ complete: false }), 'target-scene')
		).rejects.toMatchObject({
			name: 'SceneDraftError',
			code: 'scene_not_complete'
		});
		expect(provider.prepare).not.toHaveBeenCalled();
	});

	it('cancels before generation without calling the provider or changing screenplay content', async () => {
		const provider = providerReturning({
			fountain: 'EXT. BUS DEPOT - DAWN\n\nA bus idles.'
		});
		const source = screenplay();
		const before = JSON.stringify(source);
		const controller = new AbortController();
		controller.abort();

		await expect(
			createSceneDraftService(provider).prepare(source, 'target-scene', {
				signal: controller.signal
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(provider.prepare).not.toHaveBeenCalled();
		expect(JSON.stringify(source)).toBe(before);
	});

	it('rejects a changed slugline and a response containing more than one scene', async () => {
		const changed = createSceneDraftService(
			providerReturning({ fountain: 'EXT. TRAIN DEPOT - DAWN\n\nA train idles.' })
		);
		await expect(changed.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'slugline_mismatch'
		});

		const multiple = createSceneDraftService(
			providerReturning({
				fountain:
					'EXT. BUS DEPOT - DAWN\n\nA bus idles.\n\nINT. CITY BUS - MORNING\n\nThe doors close.'
			})
		);
		await expect(multiple.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'not_one_scene'
		});
	});

	it('preserves a forced Fountain slugline beginning with a dot', async () => {
		const source = screenplay();
		const forced: ScriptDocument = {
			...source,
			elements: source.elements.map((element) =>
				element.id === 'target-heading' ? { ...element, text: '.A VOID BETWEEN ROOMS' } : element
			)
		};
		const preview = await createSceneDraftService(
			providerReturning({
				fountain: '.A VOID BETWEEN ROOMS\n\nMaya opens the letter.'
			})
		).prepare(forced, 'target-scene');

		expect(preview.slugline).toBe('.A VOID BETWEEN ROOMS');
		expect(preview.fountain.startsWith('.A VOID BETWEEN ROOMS\n')).toBe(true);
		expect(preview.bodyElements.map((element) => element.text)).toEqual(['Maya opens the letter.']);
	});

	it('preserves a nonstandard slugline exactly while forcing it only for Fountain parsing', async () => {
		const source = screenplay();
		const nonstandard: ScriptDocument = {
			...source,
			elements: source.elements.map((element) =>
				element.id === 'target-heading'
					? { ...element, text: 'THE SPACE BETWEEN DEPARTURES' }
					: element
			)
		};
		const preview = await createSceneDraftService().prepare(nonstandard, 'target-scene');

		expect(preview.slugline).toBe('THE SPACE BETWEEN DEPARTURES');
		expect(preview.fountain.startsWith('.THE SPACE BETWEEN DEPARTURES\n')).toBe(true);
		expect(preview.bodyElements.length).toBeGreaterThan(0);
		expect(preview.bodyElements.every((element) => element.type !== 'scene_heading')).toBe(true);

		await expect(
			createSceneDraftService(
				providerReturning({
					fountain: 'THE SPACE BETWEEN DEPARTURES\n\nMaya opens the letter.'
				})
			).prepare(nonstandard, 'target-scene')
		).rejects.toMatchObject({ code: 'slugline_mismatch' });
	});

	it('rejects characters that were not established or supplied by the writer', async () => {
		const service = createSceneDraftService(
			providerReturning({
				fountain: 'EXT. BUS DEPOT - DAWN\n\nJONAH\nYou missed it.'
			})
		);

		await expect(service.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'unknown_character'
		});
	});

	it('accepts a silent scene without manufacturing dialogue', async () => {
		const service = createSceneDraftService(
			providerReturning({
				fountain: 'EXT. BUS DEPOT - DAWN\n\nThe first bus idles beneath a dead departure board.'
			})
		);
		const preview = await service.prepare(screenplay(), 'target-scene');

		expect(preview.bodyElements).toHaveLength(1);
		expect(preview.bodyElements[0]?.type).toBe('action');
		expect(preview.bodyElements.some((element) => element.type === 'character')).toBe(false);
		expect(preview.bodyElements.some((element) => element.type === 'dialogue')).toBe(false);
	});

	it('keeps missing outline fields safe with a slugline-only local preview', async () => {
		const service = createSceneDraftService(createLocalSceneDraftProvider());
		const preview = await service.prepare(
			screenplay({ whatHappens: null, keyTakeaways: [], cardNotes: null }),
			'target-scene'
		);

		expect(preview.fountain).toBe('EXT. BUS DEPOT - DAWN\n');
		expect(preview.bodyElements).toEqual([]);
		expect(preview.warnings).toContain(
			'This draft contains only the slugline. Add What Happens before inserting.'
		);
		expect(preview.warnings).toContain('This draft contains no screenplay body yet.');
	});

	it('uses the deterministic local provider without adding takeaways as spoken lines', async () => {
		const preview = await createSceneDraftService().prepare(screenplay(), 'target-scene');

		expect(preview.fountain).toContain('EXT. BUS DEPOT - DAWN\n\nMaya opens the letter.');
		expect(preview.fountain).toContain('The first bus idles.');
		expect(preview.fountain).not.toContain('Leaving is not the same as escaping.');
		expect(preview.bodyElements.every((element) => element.type === 'action')).toBe(true);
		expect(preview.bodyElements.some((element) => element.text.startsWith('MAYA '))).toBe(true);
		expect(preview.continuityQuestions).toContain('Does Maya still have the station key?');
		expect(preview.continuityQuestions).toContain(
			'What should carry forward from INT. KITCHEN - NIGHT (Maya hides the letter)?'
		);
		expect(preview.continuityQuestions).toContain(
			'What must be in place before INT. CITY BUS - MORNING (The bus leaves without Maya)?'
		);
	});

	it('shapes compound card prose into ordered, present-tense visual beats', async () => {
		const preview = await createSceneDraftService().prepare(
			screenplay({
				whatHappens:
					'The departure board flickered. Maya was watching the empty gate. She will open the letter while the first bus was idling.'
			}),
			'target-scene'
		);
		const action = preview.bodyElements
			.filter((element) => element.type === 'action')
			.map((element) => element.text)
			.join('\n');

		expect(action).toContain('The departure board flickers.');
		expect(action).toContain('Maya watches the empty gate.');
		expect(action).toContain('She opens the letter.');
		expect(action).toContain('The first bus idles.');
		expect(action).not.toMatch(/\b(?:flickered|was watching|will open|was idling)\b/iu);
		expect(action.indexOf('She opens the letter.')).toBeLessThan(
			action.indexOf('The first bus idles.')
		);
		expect(preview.fountain).not.toContain('Does Maya still have the station key?');
		expect(preview.fountain).not.toContain('Maya hides the letter.');
		expect(preview.fountain).not.toContain('The bus leaves without Maya.');
	});

	it('keeps every source beat separate when a rich card can meet the half-page target', async () => {
		const preview = await createSceneDraftService().prepare(
			screenplay({
				whatHappens: [
					'Maya crossed the empty platform.',
					'The departure board flickered.',
					'The first bus idled at the curb.',
					'Maya opened the letter.',
					'She reads the first line.',
					'The driver closes the luggage bay.',
					'The engine settles.',
					'Maya checks the station clock.',
					'She reads the last line.',
					'The bus doors open.',
					'She folds the letter.',
					'Maya stopped beside the painted line.'
				].join('\n')
			}),
			'target-scene'
		);

		expect(
			preview.bodyElements.filter((element) => element.type === 'action').length
		).toBeGreaterThanOrEqual(13);
		expect(preview.warnings).not.toContain(
			'This draft is shorter than the usual half-page target. Review whether the scene needs another visible beat.'
		);
		expect(preview.warnings).not.toContain(
			'This draft is longer than the usual page-and-a-half target. Keep the extra length only if the scene needs it.'
		);
		expect(preview.fountain).not.toMatch(/\b(?:crossed|flickered|idled|opened|stopped)\b/iu);
	});

	it('uses approved sample cadence without copying sample prose', async () => {
		const source = screenplay({
			whatHappens:
				'Maya opens the letter. The bus idles. She checks the clock. The driver closes the doors.'
		});
		const longCadence: ScriptDocument = {
			...source,
			metadata: {
				...source.metadata,
				drafting: {
					...source.metadata.drafting,
					styleSamples: [
						{
							id: 'long-sample',
							label: 'Long action',
							fountain:
								'INT. KITCHEN - NIGHT\n\nA drawer opens. A hand searches the dark. The drawer closes.',
							approved: true
						}
					]
				}
			}
		};
		const defaultPreview = await createSceneDraftService().prepare(source, 'target-scene');
		const shapedPreview = await createSceneDraftService().prepare(longCadence, 'target-scene');

		expect(shapedPreview.bodyElements.length).toBeLessThan(defaultPreview.bodyElements.length);
		expect(shapedPreview.fountain).not.toContain('A drawer opens.');
		for (const fact of ['Maya opens the letter.', 'The bus idles.', 'She checks the clock.']) {
			expect(shapedPreview.fountain).toContain(fact);
		}
	});

	it('never borrows a project-wide character who is absent from the selected card', async () => {
		const preview = await createSceneDraftService().prepare(
			screenplay({
				whatHappens: 'The first bus idles.',
				keyTakeaways: ['Leaving is not the same as escaping.'],
				cardNotes: null,
				plannedCharacters: []
			}),
			'target-scene',
			{
				characterContext: [
					{
						name: 'Orson',
						description: 'A conductor from another sequence.',
						storyContext: 'Orson appears much later.'
					}
				]
			}
		);

		expect(preview.fountain).not.toMatch(/\b(?:MAYA|ORSON)\b/u);
		expect(preview.bodyElements.some((element) => element.type === 'character')).toBe(false);
		expect(preview.bodyElements.every((element) => element.type === 'action')).toBe(true);
	});

	it('prepares a fresh paragraph rhythm for Try Again without changing the writer facts', async () => {
		const source = screenplay({
			whatHappens: 'Maya opens the letter. The first bus idles. She folds the page and stays put.'
		});
		const service = createSceneDraftService();
		const first = await service.prepare(source, 'target-scene', { attempt: 0 });
		const retried = await service.prepare(source, 'target-scene', { attempt: 1 });

		expect(first.fountain).not.toBe(retried.fountain);
		for (const fact of [
			'Maya opens the letter.',
			'The first bus idles.',
			'She folds the page and stays put.'
		]) {
			expect(first.fountain).toContain(fact);
			expect(retried.fountain).toContain(fact);
		}
		expect(first.fountain).not.toContain('Leaving is not the same as escaping.');
		expect(retried.fountain).not.toContain('Leaving is not the same as escaping.');
	});

	it('varies a one-beat card on Try Again without changing its sole writer fact', async () => {
		const source = screenplay({
			whatHappens: 'The first bus idles.',
			keyTakeaways: [],
			cardNotes: null,
			plannedCharacters: []
		});
		const service = createSceneDraftService();
		const first = await service.prepare(source, 'target-scene', { attempt: 0 });
		const retried = await service.prepare(source, 'target-scene', { attempt: 1 });

		expect(first.fountain).not.toBe(retried.fountain);
		expect(first.fountain).toContain('The first bus idles.');
		expect(retried.fountain).toContain('The first bus idles.');
		expect(first.fountain).not.toMatch(/\bMAYA\b/u);
		expect(retried.fountain).not.toMatch(/\bMAYA\b/u);
	});

	it('uses notes and story context to vary subtext without copying either into the screenplay', async () => {
		const source = screenplay({
			whatHappens: 'Maya opens the letter.',
			cardNotes: 'Keep the station key unresolved.'
		});
		const changedContext: ScriptDocument = {
			...source,
			metadata: {
				...source.metadata,
				drafting: {
					...source.metadata.drafting,
					storyContext: 'Maya has already chosen the city, but refuses to admit it.'
				}
			}
		};
		const baseline = await createSceneDraftService().prepare(source, 'target-scene');
		const reshaped = await createSceneDraftService().prepare(changedContext, 'target-scene');

		expect(baseline.fountain).not.toBe(reshaped.fountain);
		expect(baseline.fountain).not.toContain('Keep the station key unresolved.');
		expect(reshaped.fountain).not.toContain('Maya has already chosen the city');
		expect(reshaped.warnings).toContain(
			'Check the draft against this card note: Keep the station key unresolved.'
		);
	});

	it('uses known characters for explicit dialogue and honors silent-card guidance', async () => {
		const spoken = await createSceneDraftService().prepare(
			screenplay({
				whatHappens: 'MAYA: "Not yet." The first bus idles at the curb.'
			}),
			'target-scene'
		);
		expect(spoken.bodyElements.slice(0, 2).map((element) => element.type)).toEqual([
			'character',
			'dialogue'
		]);
		expect(
			spoken.bodyElements.some((element) => element.text === 'The first bus idles at the curb.')
		).toBe(true);

		const silent = await createSceneDraftService().prepare(
			screenplay({
				whatHappens: 'MAYA: "Not yet." The first bus idles at the curb.',
				cardNotes: 'No dialogue. Keep the choice private.'
			}),
			'target-scene'
		);
		expect(silent.bodyElements.some((element) => element.type === 'dialogue')).toBe(false);
		expect(silent.bodyElements.some((element) => element.type === 'character')).toBe(false);
	});

	it('rejects Key Takeaways copied into dialogue instead of held as subtext', async () => {
		const service = createSceneDraftService(
			providerReturning({
				fountain: 'EXT. BUS DEPOT - DAWN\n\nMAYA\nLeaving is not the same as escaping.'
			})
		);

		await expect(service.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'unsupported_element'
		});
	});

	it('rejects review flags and camera directions embedded in screenplay text', async () => {
		const reviewFlag = createSceneDraftService(
			providerReturning({
				fountain: 'EXT. BUS DEPOT - DAWN\n\nWARNING: Check the station key.'
			})
		);
		await expect(reviewFlag.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'unsupported_element'
		});

		const cameraDirection = createSceneDraftService(
			providerReturning({
				fountain: 'EXT. BUS DEPOT - DAWN\n\nCLOSE ON Maya and the letter.'
			})
		);
		await expect(cameraDirection.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'unsupported_element'
		});

		const audienceDirection = createSceneDraftService(
			providerReturning({
				fountain: 'EXT. BUS DEPOT - DAWN\n\nWE SEE Maya and the letter.'
			})
		);
		await expect(audienceDirection.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'unsupported_element'
		});

		const inlineCamera = createSceneDraftService(
			providerReturning({
				fountain:
					'EXT. BUS DEPOT - DAWN\n\nMaya opens the letter as the camera pushes toward the seal.'
			})
		);
		await expect(inlineCamera.prepare(screenplay(), 'target-scene')).rejects.toMatchObject({
			code: 'unsupported_element'
		});
	});

	it('removes a camera instruction from a local card without losing the preceding action', async () => {
		const preview = await createSceneDraftService().prepare(
			screenplay({
				whatHappens: 'Maya opens the letter as the camera pushes toward the seal.'
			}),
			'target-scene'
		);

		expect(preview.fountain).toContain('Maya opens the letter.');
		expect(preview.fountain).not.toMatch(/\bcamera\b/iu);
		expect(preview.warnings).toContain(
			'A camera instruction from What Happens was left outside the draft: Maya opens the letter as the camera pushes toward the seal.'
		);
	});

	it('returns a typed provider failure without mutating the screenplay', async () => {
		const provider: SceneDraftProvider = {
			prepare: vi.fn().mockRejectedValue(new Error('network unavailable'))
		};
		const source = screenplay();
		const before = JSON.stringify(source);

		await expect(createSceneDraftService(provider).prepare(source, 'target-scene')).rejects.toEqual(
			expect.objectContaining<Partial<SceneDraftError>>({
				name: 'SceneDraftError',
				code: 'provider_failed'
			})
		);
		expect(JSON.stringify(source)).toBe(before);
	});
});
