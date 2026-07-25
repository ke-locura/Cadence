import { describe, expect, it } from 'vitest';
import { collectCharacterUsage } from './characters';
import { ELEMENT_TYPES } from './constants';
import { deriveLocations, deriveOutline, deriveScenes } from './derive';
import { importFdxDocument, serializeToFdx } from './fdx';
import { paginateDocument } from './pagination';
import { importFountainDocument } from './parser';
import {
	PERFORMANCE_FIXTURE_CHARACTER_COUNT,
	PERFORMANCE_FIXTURE_SCENE_COUNT,
	PERFORMANCE_FIXTURE_SCRIPT_PAGE_COUNT,
	performanceScreenplayFixture
} from './performance-fixture';
import { serializeToPlainText } from './plain-text';
import { deriveSceneRanges } from './scene-ops';
import { scriptDocumentSchema } from './schemas';
import { elementsToProseMirror, proseMirrorToElements } from './screenplay-extension';
import { serializeToFountain } from './serializer';
import { computeDocumentStatistics } from './statistics';

const GENEROUS_OPERATION_BUDGET_MS = 5_000;

interface TimedResult<T> {
	result: T;
	durationMs: number;
}

function measure<T>(label: string, operation: () => T): TimedResult<T> {
	const startedAt = performance.now();
	const result = operation();
	const durationMs = performance.now() - startedAt;
	console.info(`[screenplay-performance] ${label}: ${durationMs.toFixed(2)} ms`);
	return { result, durationMs };
}

describe('production-scale screenplay fixture', () => {
	it('represents the full large-project regression envelope', () => {
		const validation = scriptDocumentSchema.safeParse(performanceScreenplayFixture);
		expect(validation.success).toBe(true);

		const scenes = deriveScenes(performanceScreenplayFixture);
		const characters = collectCharacterUsage(performanceScreenplayFixture);
		const pagination = paginateDocument(performanceScreenplayFixture);
		const notes = performanceScreenplayFixture.elements.filter(
			(element) => element.type === 'note'
		);
		const shots = performanceScreenplayFixture.elements.filter(
			(element) => element.type === 'shot'
		);
		const actBreaks = performanceScreenplayFixture.elements.filter(
			(element) => element.type === 'act_break'
		);
		const dualDialogue = performanceScreenplayFixture.elements.filter(
			(element) =>
				element.type === 'dialogue' &&
				element.metadata.dualDialogueGroupId === 'performance-dual-dialogue-032'
		);
		const longDialogue = performanceScreenplayFixture.elements.find(
			(element) => element.id === 'performance-dialogue-017-primary'
		);
		const allText = performanceScreenplayFixture.elements.map((element) => element.text).join('\n');
		const scriptPageCount = pagination.pages.filter((page) => page.kind === 'script').length;
		console.info(
			`[screenplay-performance] fixture profile: ${performanceScreenplayFixture.elements.length} elements, ${scenes.length} scenes, ${characters.length} characters, ${scriptPageCount} script pages`
		);

		expect(scenes).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT);
		expect(new Set(scenes.map((scene) => scene.cardStatus))).toEqual(
			new Set(['idea', 'draft', 'revised', 'complete'])
		);
		expect(scenes.filter((scene) => scene.status === 'complete')).toHaveLength(20);
		expect(scenes.every((scene) => scene.summary && scene.location && scene.timeOfDay)).toBe(true);

		expect(characters).toHaveLength(PERFORMANCE_FIXTURE_CHARACTER_COUNT);
		expect(characters.every((character) => character.count >= 5)).toBe(true);
		expect(notes).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT * 2);
		expect(shots.map((shot) => shot.text)).toEqual([
			'THE RELAY DISPLAY',
			'THE FLOODED PLATFORM',
			'THE FINAL COUNTER'
		]);
		expect(
			actBreaks.map((actBreak) => ({
				text: actBreak.text,
				actNumber: actBreak.metadata.actNumber,
				label: actBreak.metadata.label
			}))
		).toEqual([
			{ text: 'ACT ONE', actNumber: 1, label: 'ACT ONE' },
			{ text: 'ACT TWO', actNumber: 2, label: 'ACT TWO' },
			{ text: 'ACT THREE', actNumber: 3, label: 'ACT THREE' }
		]);
		expect(new Set(performanceScreenplayFixture.elements.map((element) => element.type))).toEqual(
			new Set(ELEMENT_TYPES)
		);
		expect(
			notes.some((note) => note.type === 'note' && note.metadata.noteKind === 'production')
		).toBe(true);
		expect(dualDialogue).toHaveLength(2);
		expect(new Set(dualDialogue.map((dialogue) => dialogue.characterId)).size).toBe(2);

		expect(longDialogue?.type).toBe('dialogue');
		expect(longDialogue?.text.split('\n')).toHaveLength(72);
		expect(allText).toMatch(/\p{Script=Arabic}/u);
		expect(allText).toMatch(/\p{Script=Hebrew}/u);
		expect(allText).toMatch(/\p{Script=Han}/u);
		expect(allText).toContain('🎬');

		// The title page is counted separately; the script itself remains close to 120 pages.
		expect(scriptPageCount).toBe(PERFORMANCE_FIXTURE_SCRIPT_PAGE_COUNT);
		expect(pagination.continuationFragments.some((fragment) => fragment.generated === 'more')).toBe(
			true
		);
		expect(
			pagination.continuationFragments.some(
				(fragment) => fragment.generated === 'continued_character'
			)
		).toBe(true);
	});

	it('keeps derivation, pagination, editor projection, and export preparation responsive', () => {
		const derivation = measure('scene/outline/location/statistics derivation', () => ({
			ranges: deriveSceneRanges(performanceScreenplayFixture),
			scenes: deriveScenes(performanceScreenplayFixture),
			outline: deriveOutline(performanceScreenplayFixture),
			locations: deriveLocations(performanceScreenplayFixture),
			characters: collectCharacterUsage(performanceScreenplayFixture),
			statistics: computeDocumentStatistics(performanceScreenplayFixture)
		}));
		expect(derivation.durationMs).toBeLessThan(GENEROUS_OPERATION_BUDGET_MS);
		expect(derivation.result.ranges).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT);
		expect(derivation.result.scenes).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT);
		expect(derivation.result.outline).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT);
		expect(derivation.result.locations).toHaveLength(16);
		expect(derivation.result.characters).toHaveLength(PERFORMANCE_FIXTURE_CHARACTER_COUNT);
		expect(derivation.result.statistics.scenes).toBe(PERFORMANCE_FIXTURE_SCENE_COUNT);

		const pagination = measure('deterministic pagination', () =>
			paginateDocument(performanceScreenplayFixture)
		);
		expect(pagination.durationMs).toBeLessThan(GENEROUS_OPERATION_BUDGET_MS);
		expect(pagination.result.pageCount).toBeGreaterThanOrEqual(119);
		expect(pagination.result.warnings).toEqual([]);

		const editorProjection = measure('canonical editor projection round-trip', () => {
			const proseMirror = elementsToProseMirror(performanceScreenplayFixture.elements);
			return proseMirrorToElements(proseMirror, performanceScreenplayFixture.elements);
		});
		expect(editorProjection.durationMs).toBeLessThan(GENEROUS_OPERATION_BUDGET_MS);
		expect(editorProjection.result).toHaveLength(performanceScreenplayFixture.elements.length);
		expect(editorProjection.result.map((element) => element.id)).toEqual(
			performanceScreenplayFixture.elements.map((element) => element.id)
		);

		const exportPreparation = measure('Fountain/FDX/plain-text export preparation', () => ({
			fountain: serializeToFountain(performanceScreenplayFixture),
			fdx: serializeToFdx(performanceScreenplayFixture),
			plainText: serializeToPlainText(performanceScreenplayFixture)
		}));
		expect(exportPreparation.durationMs).toBeLessThan(GENEROUS_OPERATION_BUDGET_MS);
		expect(exportPreparation.result.fountain).toContain('THE LONG SIGNAL');
		expect(exportPreparation.result.fdx).toContain('<FinalDraft');
		expect(exportPreparation.result.plainText).toContain('Transmission 72 remains in sequence.');
	});

	it('round-trips every supported Fountain and Final Draft semantic', () => {
		const fountain = serializeToFountain(performanceScreenplayFixture);
		const fountainImport = importFountainDocument(fountain, {
			id: performanceScreenplayFixture.id,
			projectId: performanceScreenplayFixture.projectId,
			title: performanceScreenplayFixture.title
		});
		expect(fountainImport.ok).toBe(true);
		if (!fountainImport.ok) return;

		expect(new Set(fountainImport.document.elements.map((element) => element.type))).toEqual(
			new Set(ELEMENT_TYPES)
		);
		expect(
			fountainImport.document.elements.filter((element) => element.type === 'scene_heading')
		).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT);
		expect(
			fountainImport.document.elements
				.filter((element) => element.type === 'shot')
				.map((element) => element.text)
		).toEqual(['THE RELAY DISPLAY', 'THE FLOODED PLATFORM', 'THE FINAL COUNTER']);
		expect(
			fountainImport.document.elements
				.filter((element) => element.type === 'act_break')
				.map((element) => element.text)
		).toEqual(['ACT ONE', 'ACT TWO', 'ACT THREE']);
		expect(
			fountainImport.document.elements.some(
				(element) =>
					element.type === 'note' &&
					element.text ===
						'Production note 80: track the relay prop, screen insert, and location continuity.'
			)
		).toBe(true);

		const fdx = serializeToFdx(performanceScreenplayFixture);
		const fdxImport = importFdxDocument(fdx, {
			id: performanceScreenplayFixture.id,
			projectId: performanceScreenplayFixture.projectId,
			title: performanceScreenplayFixture.title
		});
		expect(fdxImport.ok).toBe(true);
		if (!fdxImport.ok) return;

		const fdxSupportedTypes = [
			'title_page_field',
			'scene_heading',
			'action',
			'character',
			'parenthetical',
			'dialogue',
			'transition',
			'shot'
		] as const;
		expect(new Set(fdxImport.document.elements.map((element) => element.type))).toEqual(
			new Set(fdxSupportedTypes)
		);
		expect(
			fdxImport.document.elements.filter((element) => element.type === 'scene_heading')
		).toHaveLength(PERFORMANCE_FIXTURE_SCENE_COUNT);
		expect(
			fdxImport.document.elements
				.filter((element) => element.type === 'shot')
				.map((element) => element.text)
		).toEqual(['THE RELAY DISPLAY', 'THE FLOODED PLATFORM', 'THE FINAL COUNTER']);
		expect(fdx).not.toContain('Production note 80');
		expect(fdx).not.toContain('ACT THREE');
	});
});
