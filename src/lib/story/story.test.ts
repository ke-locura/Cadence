import { describe, expect, it } from 'vitest';
import {
	buildDocument,
	createAction,
	createCharacterCue,
	createDialogue,
	createSceneHeading,
	createScriptDocument,
	deleteScene,
	deriveScenes,
	estimateRuntime,
	type ScreenplayElement,
	type ScriptDocument
} from '$lib/screenplay';
import { buildStoryGraph, type StoryGraphInput } from './graph';
import { buildPacingProfile } from './pacing';
import { brokenDependencies, buildHealthReport } from './health';
import { diffBranch, mergeScenes } from './branches';
import { runQuery } from './query';
import type { Prop, StoryDependency } from './types';

const TS = '2026-01-01T00:00:00.000Z';

interface SceneSpec {
	id: string;
	heading: string;
	action?: string;
	lines?: Array<[string, string]>;
}

/**
 * A small screenplay built from specs, so each test says what its story is.
 * Positions are assigned in order; `buildDocument` relinks scene membership.
 */
function screenplay(scenes: readonly SceneSpec[]): ScriptDocument {
	const elements: ScreenplayElement[] = [];
	for (const scene of scenes) {
		elements.push(
			createSceneHeading({
				id: `heading-${scene.id}`,
				sceneId: scene.id,
				text: scene.heading,
				createdAt: TS,
				updatedAt: TS
			})
		);
		if (scene.action) {
			elements.push(
				createAction({
					id: `action-${scene.id}`,
					sceneId: scene.id,
					text: scene.action,
					createdAt: TS,
					updatedAt: TS
				})
			);
		}
		for (const [index, [name, line]] of (scene.lines ?? []).entries()) {
			elements.push(
				createCharacterCue({
					id: `cue-${scene.id}-${index}`,
					sceneId: scene.id,
					text: name,
					createdAt: TS,
					updatedAt: TS,
					metadata: { name, extension: null }
				}),
				createDialogue({
					id: `line-${scene.id}-${index}`,
					sceneId: scene.id,
					text: line,
					createdAt: TS,
					updatedAt: TS
				})
			);
		}
	}
	const base = createScriptDocument({
		id: 'doc-1',
		projectId: 'proj-1',
		title: 'Test',
		createdAt: TS,
		updatedAt: TS
	});
	return buildDocument({ ...base, elements: [] }, elements, TS);
}

const SAMPLE = screenplay([
	{
		id: 'scene-diner',
		heading: 'INT. DINER - NIGHT',
		action: 'Rain hammers the window. John turns a brass key over in his fingers.',
		lines: [
			['JOHN', "I've been here since four."],
			['SARAH', 'You said you had it.']
		]
	},
	{
		id: 'scene-lot',
		heading: 'EXT. PARKING LOT - CONTINUOUS',
		action: 'John crosses the wet asphalt. The key is gone from his hand.',
		lines: [['JOHN', 'It was in my coat an hour ago.']]
	},
	{
		id: 'scene-apartment',
		heading: 'INT. SARAH APARTMENT - NIGHT',
		action: 'Sarah spreads photographs across the floor and studies them.'
	},
	{
		id: 'scene-vault',
		heading: 'INT. HOSPITAL BASEMENT - VAULT - NIGHT',
		action: 'A steel door. John reaches for a pocket that is empty.',
		lines: [['JOHN', 'The key. I need the key.']]
	}
]);

function graphFor(document: ScriptDocument, overrides: Partial<StoryGraphInput> = {}) {
	return buildStoryGraph({
		document,
		beats: [],
		threads: [],
		annotations: [],
		props: [],
		dependencies: [],
		lore: [],
		sceneStates: [],
		...overrides
	});
}

function dependency(overrides: Partial<StoryDependency> = {}): StoryDependency {
	return {
		id: 'dep-1',
		projectId: 'proj-1',
		kind: 'setup',
		source: { kind: 'scene', id: 'scene-lot' },
		target: { kind: 'scene', id: 'scene-vault' },
		label: 'the brass key',
		description: '',
		status: 'active',
		createdAt: TS,
		updatedAt: TS,
		...overrides
	};
}

describe('story graph', () => {
	it('derives character facts from the screenplay rather than storing them', () => {
		const john = graphFor(SAMPLE).characterFacts('JOHN');
		expect(john.sceneIds).toEqual(['scene-diner', 'scene-lot', 'scene-vault']);
		expect(john.dialogueCount).toBe(3);
		expect(john.aloneSceneIds).toEqual(['scene-lot', 'scene-vault']);
		expect(john.relationships).toEqual([{ name: 'SARAH', sharedScenes: 1 }]);
	});

	it('counts spoken words per character, ignoring action that names them', () => {
		// "Sarah spreads photographs..." is action in a scene Sarah does not speak
		// in, so it must not be counted as anything of hers.
		const sarah = graphFor(SAMPLE).characterFacts('SARAH');
		expect(sarah.sceneIds).toEqual(['scene-diner']);
		expect(sarah.words).toBe(5);
	});

	it('groups locations and totals their screen time', () => {
		const diner = graphFor(SAMPLE).locationFacts('DINER');
		expect(diner.sceneIds).toEqual(['scene-diner']);
		expect(diner.totalSeconds).toBeGreaterThan(0);
	});

	it('finds references through real connections, not text matching', () => {
		const graph = graphFor(SAMPLE);
		const references = graph.references({ kind: 'character', id: 'JOHN' }).map((node) => node.ref);
		// The apartment scene mentions nobody by cue, so it is not a reference even
		// though the prose in other scenes talks about John.
		expect(references).toEqual([
			{ kind: 'scene', id: 'scene-diner' },
			{ kind: 'scene', id: 'scene-lot' },
			{ kind: 'scene', id: 'scene-vault' }
		]);
	});

	it('resolves a scene that has been cut to null', () => {
		const graph = graphFor(SAMPLE);
		expect(graph.resolve({ kind: 'scene', id: 'scene-lot' })).not.toBeNull();
		expect(graph.resolve({ kind: 'scene', id: 'scene-gone' })).toBeNull();
	});

	it('reports scenes made unsupported by a change, transitively', () => {
		const graph = graphFor(SAMPLE, {
			dependencies: [
				dependency(),
				dependency({
					id: 'dep-2',
					source: { kind: 'scene', id: 'scene-vault' },
					target: { kind: 'scene', id: 'scene-apartment' },
					label: 'what was in the vault'
				})
			]
		});
		expect(graph.affectedBy('scene-lot').map((node) => node.ref.id)).toEqual([
			'scene-vault',
			'scene-apartment'
		]);
	});

	it('hides dismissed dependencies without deleting them', () => {
		const graph = graphFor(SAMPLE, {
			dependencies: [dependency({ status: 'dismissed' })]
		});
		expect(graph.dependencies).toHaveLength(1);
		expect(graph.dependenciesFor({ kind: 'scene', id: 'scene-vault' }).incoming).toEqual([]);
	});
});

describe('dependency warnings', () => {
	it('reports a link as broken once the writer cuts one end', () => {
		const dependencies = [dependency()];
		expect(brokenDependencies(graphFor(SAMPLE, { dependencies }))).toEqual([]);

		// The product's own scene deletion, not a hand-rolled edit.
		const cut = deleteScene(SAMPLE, 'scene-lot').document;
		expect(deriveScenes(cut).map((scene) => scene.id)).not.toContain('scene-lot');

		const broken = brokenDependencies(graphFor(cut, { dependencies }));
		expect(broken).toHaveLength(1);
		expect(broken[0].label).toBe('the brass key');
	});

	it('stops warning once the writer marks the break intentional, keeping the link', () => {
		const cut = deleteScene(SAMPLE, 'scene-lot').document;
		const dependencies = [dependency({ status: 'intentional' })];
		const graph = graphFor(cut, { dependencies });
		expect(brokenDependencies(graph)).toEqual([]);
		expect(graph.dependencies).toHaveLength(1);
	});

	it('surfaces the break in the health report as an explainable finding', () => {
		const cut = deleteScene(SAMPLE, 'scene-lot').document;
		const report = buildHealthReport(graphFor(cut, { dependencies: [dependency()] }));
		expect(report.counts.dependencies).toBe(1);
		expect(report.byCategory.dependencies[0].dependencyId).toBe('dep-1');
		// Explainable categories, never a single score.
		expect(report).not.toHaveProperty('score');
	});
});

describe('continuity from declared facts', () => {
	function prop(overrides: Partial<Prop> = {}): Prop {
		return {
			id: 'prop-key',
			projectId: 'proj-1',
			name: 'The brass key',
			description: '',
			owner: 'JOHN',
			significance: '',
			appearances: [],
			tags: [],
			createdAt: TS,
			updatedAt: TS,
			...overrides
		};
	}

	it('says nothing when the writer has declared nothing', () => {
		const report = buildHealthReport(graphFor(SAMPLE, { props: [prop()] }));
		expect(report.counts.continuity).toBe(0);
	});

	it('notices a prop used after it was declared lost', () => {
		const report = buildHealthReport(
			graphFor(SAMPLE, {
				props: [
					prop({
						appearances: [
							{ sceneId: 'scene-diner', kind: 'introduced', note: '' },
							{ sceneId: 'scene-lot', kind: 'lost', note: '' },
							{ sceneId: 'scene-vault', kind: 'used', note: '' }
						]
					})
				]
			})
		);
		expect(report.counts.continuity).toBe(1);
		expect(report.byCategory.continuity[0].title).toContain('The brass key');
	});

	it('does not complain about a prop that is only mentioned after being lost', () => {
		const report = buildHealthReport(
			graphFor(SAMPLE, {
				props: [
					prop({
						appearances: [
							{ sceneId: 'scene-lot', kind: 'lost', note: '' },
							{ sceneId: 'scene-vault', kind: 'mentioned', note: '' }
						]
					})
				]
			})
		);
		expect(report.counts.continuity).toBe(0);
	});
});

describe('story queries', () => {
	const graph = graphFor(SAMPLE);

	it('answers "where does John appear"', () => {
		const result = runQuery(graph, {
			subject: 'scene',
			clauses: [{ type: 'character_present', value: 'JOHN' }]
		});
		expect(result.scenes.map((scene) => scene.id)).toEqual([
			'scene-diner',
			'scene-lot',
			'scene-vault'
		]);
	});

	it('answers "where is John without Sarah"', () => {
		const result = runQuery(graph, {
			subject: 'scene',
			clauses: [
				{ type: 'character_present', value: 'JOHN' },
				{ type: 'character_absent', value: 'SARAH' }
			]
		});
		expect(result.scenes.map((scene) => scene.id)).toEqual(['scene-lot', 'scene-vault']);
	});

	it('answers "where is John alone"', () => {
		const result = runQuery(graph, {
			subject: 'scene',
			clauses: [{ type: 'character_alone', value: 'JOHN' }]
		});
		expect(result.scenes.map((scene) => scene.id)).toEqual(['scene-lot', 'scene-vault']);
	});

	it('answers "which scenes use the key after the diner"', () => {
		const withProp = graphFor(SAMPLE, {
			props: [
				{
					id: 'prop-key',
					projectId: 'proj-1',
					name: 'The brass key',
					description: '',
					owner: 'JOHN',
					significance: '',
					appearances: [
						{ sceneId: 'scene-diner', kind: 'introduced', note: '' },
						{ sceneId: 'scene-vault', kind: 'used', note: '' }
					],
					tags: [],
					createdAt: TS,
					updatedAt: TS
				}
			]
		});
		const result = runQuery(withProp, {
			subject: 'scene',
			clauses: [
				{ type: 'prop_present', value: 'prop-key' },
				{ type: 'after_scene', value: 'scene-diner' }
			]
		});
		expect(result.scenes.map((scene) => scene.id)).toEqual(['scene-vault']);
	});

	it('returns everything when nothing has been asked', () => {
		expect(runQuery(graph, { subject: 'scene', clauses: [] }).count).toBe(4);
	});
});

describe('pacing', () => {
	it('agrees with the runtime engine on the whole screenplay', () => {
		const profile = buildPacingProfile(SAMPLE);
		const runtime = estimateRuntime(SAMPLE);
		// The pacing profile sums the same per-scene function the runtime engine
		// sums, so the two can never disagree by more than rounding.
		expect(Math.abs(profile.totalSeconds - runtime.totalSeconds)).toBeLessThanOrEqual(1);
	});

	it('gives every scene a position on the timeline', () => {
		const profile = buildPacingProfile(SAMPLE);
		expect(profile.scenes).toHaveLength(4);
		const elapsed = profile.scenes.map((scene) => scene.elapsedSeconds);
		expect([...elapsed].sort((a, b) => a - b)).toEqual(elapsed);
		expect(elapsed.at(-1)).toBe(Math.round(profile.totalSeconds));
	});

	it('describes scenes rather than grading them', () => {
		const profile = buildPacingProfile(SAMPLE);
		const labels = profile.scenes.flatMap((scene) => scene.labels);
		expect(labels.join(' ')).not.toMatch(/\b(good|bad|poor|weak|slow|boring)\b/iu);
	});

	it('returns an empty profile for a screenplay with no scenes', () => {
		const blank = createScriptDocument({ id: 'd', projectId: 'p', title: 'x' });
		expect(buildPacingProfile(blank).scenes).toEqual([]);
	});
});

describe('branches', () => {
	const branch = (() => {
		// The writer rewrites one line and cuts one scene in their experiment.
		const withoutApartment = deleteScene(SAMPLE, 'scene-apartment').document;
		const elements = withoutApartment.elements.map((element) =>
			element.id === 'line-scene-vault-0'
				? { ...element, text: 'It was never in my coat.' }
				: element
		);
		return buildDocument(withoutApartment, elements, TS);
	})();

	it('reports scene-level changes rather than a text diff', () => {
		const diff = diffBranch(SAMPLE, branch);
		expect(diff.removed.map((entry) => entry.sceneId)).toEqual(['scene-apartment']);
		expect(diff.modified.map((entry) => entry.sceneId)).toEqual(['scene-vault']);
		expect(diff.modified[0].changes.map((change) => change.field)).toContain('dialogue');
		expect(diff.added).toEqual([]);
	});

	it('treats a rewritten heading as one scene modified, not two scenes swapped', () => {
		const renamed = buildDocument(
			SAMPLE,
			SAMPLE.elements.map((element) =>
				element.id === 'heading-scene-diner'
					? { ...element, text: 'INT. BLUEBIRD DINER - NIGHT' }
					: element
			),
			TS
		);
		const diff = diffBranch(SAMPLE, renamed);
		expect(diff.added).toEqual([]);
		expect(diff.removed).toEqual([]);
		expect(diff.modified.map((entry) => entry.sceneId)).toEqual(['scene-diner']);
	});

	it('cherry-picks one scene into the main draft without touching the rest', () => {
		const result = mergeScenes(SAMPLE, branch, ['scene-vault']);
		expect(result.replaced).toEqual(['scene-vault']);
		expect(result.inserted).toEqual([]);

		const merged = deriveScenes(result.document);
		// The scene the writer chose came across.
		expect(
			result.document.elements.find((element) => element.id === 'line-scene-vault-0')?.text
		).toBe('It was never in my coat.');
		// Everything they did not choose stayed exactly as it was, including the
		// scene the branch had cut.
		expect(merged.map((scene) => scene.id)).toEqual([
			'scene-diner',
			'scene-lot',
			'scene-apartment',
			'scene-vault'
		]);
	});

	it('inserts a scene the target does not have, in the order the branch wrote it', () => {
		const added = (() => {
			const ordered = [...SAMPLE.elements];
			const index = ordered.findIndex((element) => element.id === 'heading-scene-apartment');
			ordered.splice(
				index,
				0,
				createSceneHeading({
					id: 'heading-scene-alley',
					sceneId: 'scene-alley',
					text: 'EXT. ALLEY - NIGHT',
					createdAt: TS
				}),
				createAction({
					id: 'action-scene-alley',
					sceneId: 'scene-alley',
					text: 'Someone is waiting.',
					createdAt: TS
				})
			);
			return buildDocument(SAMPLE, ordered, TS);
		})();

		const result = mergeScenes(SAMPLE, added, ['scene-alley']);
		expect(result.inserted).toEqual(['scene-alley']);
		expect(deriveScenes(result.document).map((scene) => scene.id)).toEqual([
			'scene-diner',
			'scene-lot',
			'scene-alley',
			'scene-apartment',
			'scene-vault'
		]);
	});

	it('never removes anything from the branch it merged from', () => {
		const before = JSON.stringify(branch);
		mergeScenes(SAMPLE, branch, ['scene-vault']);
		expect(JSON.stringify(branch)).toBe(before);
	});

	it('reports scenes it was asked for but could not find', () => {
		const result = mergeScenes(SAMPLE, branch, ['scene-apartment']);
		expect(result.missing).toEqual(['scene-apartment']);
		expect(result.document).toBe(SAMPLE);
	});
});
