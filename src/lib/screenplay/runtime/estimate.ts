// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Logic and documentation recovered verbatim from the SSR bundle. The exported
// interfaces below were erased by compilation and have been re-derived from the
// object this function actually returns.

/**
 * ============================================================
 * FILE ROLE
 * ============================================================
 *
 * DANGER ZONE. This is the most consequential file in Cadence.
 *
 * WHAT THIS IS
 *
 * One function, `estimateRuntime`, that reads a screenplay and works out how
 * many minutes the finished film will run. Everything else in this file exists
 * to support that one answer.
 *
 * WHY IT EXISTS
 *
 * The industry rule of thumb is "one page, one minute". It is a decent average
 * and a poor guess for any particular script, because a page of rapid argument
 * and a page of dense action do not play at the same speed. This file reads what
 * is actually written instead of measuring how much of it there is.
 *
 * WHAT GOES IN
 *
 *   - a `ScriptDocument`, which is the screenplay as data
 *   - optional settings: a page count, a genre chosen by the writer, a config
 *
 * WHAT COMES OUT
 *
 *   - a `RuntimeEstimate`: roughly forty numbers describing the film. Total
 *     minutes, a confidence range, a per scene breakdown, act boundaries, how
 *     the time divides between speech and action, and so on.
 *
 * This is business logic, and it is PURE. Same screenplay in, same numbers
 * out, every time. No clock, no randomness, no reading from disk, nothing saved.
 * That is deliberate and it is what makes it testable. Keep it that way.
 *
 * WHO USES IT
 *
 *   - RuntimePanel.svelte             the panel beside the editor
 *   - StatisticsPanel.svelte          the statistics panel
 *   - statistics.ts                   the page and word counts in the status bar
 *   - craft/insights.ts               observations about how a draft is changing
 *   - the journey page                progress over time
 *   - validation.test.ts              the accuracy gate that can fail the build
 *
 * WHAT IT DEPENDS ON
 *
 *   - config.ts       every weight in the model. No number is hardcoded here.
 *   - text.ts         reads prose and finds the physical actions in it
 *   - dialogue.ts     how long a speech takes to say
 *   - action.ts       how long a paragraph of action plays
 *   - structure.ts    the cost of cutting between scenes
 *   - genre.ts        guesses what kind of film this is from its vocabulary
 *   - pace.ts         turns the numbers into a phrase like "action heavy"
 *
 * ============================================================
 * IF YOU CHANGE THIS
 * ============================================================
 *
 * You should check:
 *
 *   1. `npx vitest run --project=server src/lib/screenplay/runtime/`
 *      `validation.test.ts` will fail the build if overall accuracy drops.
 *   2. `npm run runtime:report` shows all ten reference films at once, so you
 *      can see whether you fixed one and broke another.
 *   3. Open a real screenplay in the application and look at the panel. The
 *      test corpus is synthetic and has been wrong before. See below.
 *
 * A small change here can cause:
 *
 *   - a different number in front of every writer, with no visible UI change
 *   - the build failing on accuracy
 *   - the production journey moving a project to a different stage, because
 *     stage inference reads page and scene counts derived from here
 *
 * ============================================================
 * TWO MISTAKES ALREADY MADE HERE, SO YOU DO NOT REPEAT THEM
 * ============================================================
 *
 * 1. THE ESTIMATE MUST NOT DEPEND ON THE PAGE COUNT.
 *
 *    Dialogue delivery was once priced from "dialogue words per page". That
 *    made the answer depend on the paginator: the same screenplay came out
 *    eight minutes apart depending on whether the caller passed a page count
 *    or let it be measured, and a script that repaginated by fifteen per cent
 *    moved by half an hour. `validation.test.ts` now asserts directly that the
 *    page count cannot change the answer. Do not reintroduce a page term.
 *
 * 2. A GOOD SCORE ON THE CORPUS IS NOT THE SAME AS BEING RIGHT.
 *
 *    The corpus in `calibration.ts` is made of synthesised screenplays, not
 *    real ones. Its prose was once written as one long run on sentence per
 *    paragraph, which is nothing like real screenplay prose. The model scored
 *    2.64% error against it while over running a real screenplay by forty two
 *    minutes. If you tune against the corpus, check a real script too.
 *
 * ============================================================
 *
 * The original design note follows.
 *
 * Runtime is the sum of independent components, each priced by the thing it
 * actually is: speech by how long it takes to say, action by how many things
 * happen and how long each takes, structure by how often the film cuts and how
 * far it travels when it does. Genre nudges the rates, sequences compress, and
 * one calibration scalar corrects for systematic bias.
 *
 * Nothing here is priced by the page. The page is reported alongside the answer
 * so a writer can see how far their script sits from the convention, which is
 * the useful thing a page count can tell them.
 */

import { deriveScenes } from '../derive';
import { estimateElementPages, estimatePageCount } from '../pagination';
import type { ScreenplayElement, ScriptDocument } from '../types';
import { countWords } from '../words';
import { timeAction } from './action';
import { DEFAULT_RUNTIME_CONFIG, type Genre, type RuntimeConfig } from './config';
import { markRapidExchanges, timeSpeech } from './dialogue';
import { inferGenre } from './genre';
import { readPace, type RuntimePace } from './pace';
import {
	readSceneShape,
	sceneOverheadSeconds,
	sequenceCompression,
	transitionSeconds,
	type SceneShape,
	type SequenceKind
} from './structure';
import { isOffCamera } from './text';

export interface SceneTiming {
	sceneId: string | null;
	heading: string;
	index: number;
	seconds: number;
	dialogueSeconds: number;
	actionSeconds: number;
	structureSeconds: number;
	words: number;
	/** Seconds of screen time per page of script, for this scene alone. */
	intensity: number;
	sequence: SequenceKind;
	silent: boolean;
}

export interface ActTiming {
	index: number;
	label: string;
	startScene: number;
	endScene: number;
	seconds: number;
	share: number;
	/** False when the act boundary was inferred rather than written. */
	explicit: boolean;
}

export interface RuntimeComponent {
	label: string;
	seconds: number;
	share: number;
}

export interface RuntimeEstimate {
	minutes: number;
	totalSeconds: number;
	rangeMinutes: { low: number; high: number };
	confidence: number;
	pace: RuntimePace;
	paceCopy: string;
	genre: Genre;
	genreConfidence: number;
	components: RuntimeComponent[];
	scenes: SceneTiming[];
	dialogueSeconds: number;
	actionSeconds: number;
	transitionSeconds: number;
	sceneChangeSeconds: number;
	silentSeconds: number;
	words: number;
	dialogueWords: number;
	actionWords: number;
	dialogueDensity: number;
	actionDensity: number;
	sceneCount: number;
	pages: number;
	speeches: number;
	actionBeats: number;
	averageSceneSeconds: number;
	averageDialogueWordsPerMinute: number;
	averageActionBeatsPerMinute: number;
	pagesPerMinute: number;
	wordsPerMinute: number;
	scenesPerMinute: number;
	estimatedActs: number;
	longestScene: SceneTiming | null;
	shortestScene: SceneTiming | null;
	fastestScene: SceneTiming | null;
	slowestScene: SceneTiming | null;
	montageScenes: number;
	silentScenes: number;
	pageRuleMinutes: number;
	ratioToPageRule: number;
	acts: ActTiming[];
	actsAreExplicit: boolean;
}

export interface EstimateRuntimeOptions {
	config?: RuntimeConfig;
	/** Supplied only so the caller avoids paginating twice. It cannot move the answer. */
	pageCount?: number;
	genre?: Genre;
	adaptiveScale?: number;
}

interface Bucket {
	dialogue: number;
	action: number;
	structure: number;
	transition: number;
	sceneChange: number;
	silent: number;
	words: number;
	speeches: number;
	beats: number;
	descriptiveSentences: number;
	actionSentences: number;
	actionParagraphs: number;
	actionWords: number;
	pages: number;
}

function emptyBucket(): Bucket {
	return {
		dialogue: 0,
		action: 0,
		structure: 0,
		transition: 0,
		sceneChange: 0,
		silent: 0,
		words: 0,
		speeches: 0,
		beats: 0,
		descriptiveSentences: 0,
		actionSentences: 0,
		actionParagraphs: 0,
		actionWords: 0,
		pages: 0
	};
}

function round(value: number, places = 1): number {
	const factor = 10 ** places;
	return Math.round(value * factor) / factor;
}

const ACT_LABELS = ['Act One', 'Act Two', 'Act Three', 'Act Four', 'Act Five'];

/**
 * The conventional weight of a feature's acts.
 *
 * A quarter, a half, a quarter is the shape a three-act feature is taught in,
 * and five acts are taught as even fifths. These are used only when the writer
 * has not said where their acts are, and the estimate says so.
 */
const CONVENTIONAL_ACT_SHARES: Record<number, number[]> = {
	1: [1],
	3: [0.25, 0.5, 0.25],
	5: [0.2, 0.2, 0.2, 0.2, 0.2]
};

/**
 * Group scenes into acts.
 *
 * Explicit breaks win outright. Without them the scenes are cut at the points
 * where cumulative screen time crosses the conventional shares, which is a
 * reading of where the weight of the script falls rather than a claim about its
 * structure. Cutting by time rather than by scene count matters: twenty short
 * scenes and four long ones are not the same first act.
 */
function buildActs(
	scenes: SceneTiming[],
	totalSeconds: number,
	actCount: number,
	explicitBreaks: number[]
): { acts: ActTiming[]; explicit: boolean } {
	if (scenes.length === 0 || totalSeconds <= 0) return { acts: [], explicit: false };

	const cuts = [...new Set(explicitBreaks)]
		.filter((index) => index > 0 && index < scenes.length)
		.sort((a, b) => a - b);
	const explicit = cuts.length > 0;

	let boundaries: number[];
	if (explicit) boundaries = cuts;
	else {
		const shares = CONVENTIONAL_ACT_SHARES[actCount] ?? CONVENTIONAL_ACT_SHARES[1];
		boundaries = [];
		let target = 0;
		let running = 0;
		let at = 0;
		for (let index = 0; index < shares.length - 1; index += 1) {
			target += shares[index] * totalSeconds;
			while (at < scenes.length && running + scenes[at].seconds <= target) {
				running += scenes[at].seconds;
				at += 1;
			}
			const cut = Math.min(Math.max(at, index + 1), scenes.length - (shares.length - 1 - index));
			if (cut > (boundaries.at(-1) ?? 0)) boundaries.push(cut);
		}
	}

	const starts = [0, ...boundaries];
	return {
		acts: starts.map((start, position) => {
			const end = (starts[position + 1] ?? scenes.length) - 1;
			let seconds = 0;
			for (let index = start; index <= end; index += 1) seconds += scenes[index]?.seconds ?? 0;
			return {
				index: position + 1,
				label: ACT_LABELS[position] ?? `Act ${position + 1}`,
				startScene: start,
				endScene: Math.max(start, end),
				seconds: round(seconds),
				share: totalSeconds === 0 ? 0 : seconds / totalSeconds,
				explicit
			};
		}),
		explicit
	};
}

export function estimateRuntime(
	document: ScriptDocument,
	options: EstimateRuntimeOptions = {}
): RuntimeEstimate {
	const config = options.config ?? DEFAULT_RUNTIME_CONFIG;
	const elementPages = estimateElementPages(document);
	const derived = deriveScenes(document, elementPages);
	const pages = options.pageCount ?? estimatePageCount(document);
	const live = document.elements.filter((element) => !element.archived);
	const byId = new Map(live.map((element) => [element.id, element]));

	let dialogueWords = 0;
	let actionWords = 0;
	let totalWords = 0;
	const corpus: string[] = [];
	for (const element of live) {
		const words = countWords(element.text);
		totalWords += words;
		corpus.push(element.text);
		if (element.type === 'dialogue') dialogueWords += words;
		else if (element.type === 'action') actionWords += words;
	}

	const inferred = inferGenre(corpus.join('\n'), totalWords);
	const genreGuess = options.genre ? { genre: options.genre, confidence: 1 } : inferred;
	const profile = config.genre[genreGuess.genre];

	/**
	 * How fast this screenplay is written to be spoken.
	 *
	 * Read once from the whole script, because it is a property of the writing
	 * rather than of any scene: a script that gives most of its words to speech is
	 * one whose characters talk across each other, and it plays quicker than an
	 * average speaking rate predicts. See `densityRateFactor` for why this is
	 * one-sided.
	 *
	 * Measured as a share of the script's own words, not as words per page. Per
	 * page was the first form of this rule and it made the estimate a function of
	 * the paginator: the same screenplay priced eight minutes apart depending on
	 * whether the caller passed a page count or let the paginator supply one, and
	 * a script that repaginated by fifteen per cent moved half an hour. Nothing
	 * else in this engine is priced by the page, deliberately, and this is now no
	 * exception.
	 */
	const spokenShare = totalWords > 0 ? dialogueWords / totalWords : 0;
	const densityRate = Math.min(
		config.dialogue.maximumDensityRate,
		1 +
			Math.max(
				0,
				(spokenShare - config.dialogue.referenceSpokenShare) / config.dialogue.referenceSpokenShare
			) *
				config.dialogue.densityRateFactor
	);
	const dialogueRate = profile.dialogueRate * densityRate;
	const scale = config.calibrationScale * (options.adaptiveScale ?? 1);

	const sceneTimings: SceneTiming[] = [];
	const totals = emptyBucket();
	const visitedLocations = new Set<string>();
	let previousShape: SceneShape | null = null;
	let montageScenes = 0;
	let silentScenes = 0;
	/** Scene indices at which the writer placed an act break. */
	const actBreakScenes: number[] = [];

	/** Time one scene's elements and fold them into the totals. */
	function addScene(
		members: ScreenplayElement[],
		heading: string | null,
		sceneId: string | null,
		index: number
	): void {
		const bucket = emptyBucket();
		const shape = readSceneShape(heading);
		const speeches = members.filter((element) => element.type === 'dialogue');
		const rapid = markRapidExchanges(
			speeches.map((element) => countWords(element.text)),
			config
		);
		const rapidById = new Map(speeches.map((element, at) => [element.id, rapid[at]]));
		let lastCue: ScreenplayElement | null = null;
		let spokenWords = 0;

		for (const element of members) {
			if (element.archived) continue;
			const words = countWords(element.text);
			bucket.words += words;
			bucket.pages += elementPages.get(element.id) ?? 0;
			switch (element.type) {
				case 'character':
					lastCue = element;
					break;
				case 'dialogue': {
					const extension =
						lastCue && 'metadata' in lastCue
							? ((lastCue.metadata as { extension?: string | null }).extension ?? null)
							: null;
					const timing = timeSpeech(
						element.text,
						{
							offCamera: isOffCamera(lastCue?.text ?? '', extension),
							rapidExchange: rapidById.get(element.id) ?? false,
							rateScale: dialogueRate
						},
						config
					);
					bucket.dialogue += timing.seconds;
					bucket.speeches += 1;
					spokenWords += timing.words;
					break;
				}
				case 'parenthetical':
					bucket.dialogue += config.dialogue.parentheticalSeconds;
					break;
				case 'action': {
					const timing = timeAction(element.text, config);
					bucket.action += timing.seconds * profile.actionScale;
					bucket.beats += timing.beats;
					bucket.descriptiveSentences += timing.descriptiveSentences;
					bucket.actionSentences += timing.descriptiveSentences + timing.beats;
					bucket.actionParagraphs += 1;
					bucket.actionWords += timing.words;
					break;
				}
				case 'shot':
					bucket.structure += config.structure.shotSeconds;
					break;
				case 'transition': {
					const seconds = transitionSeconds(element.text, config);
					bucket.transition += seconds;
					bucket.structure += seconds;
					break;
				}
				case 'act_break':
					actBreakScenes.push(sceneTimings.length);
					break;
				default:
					break;
			}
		}

		if (bucket.dialogue + bucket.action + bucket.structure <= 0 && members.length === 0) return;

		if (heading) {
			const location = (shape.location ?? '').toUpperCase();
			const overhead = sceneOverheadSeconds(
				{
					shape,
					previous: previousShape,
					firstVisit: location.length > 0 && !visitedLocations.has(location),
					overheadScale: profile.sceneOverheadScale
				},
				config
			);
			if (location.length > 0) visitedLocations.add(location);
			bucket.sceneChange += overhead;
			bucket.structure += overhead;
			previousShape = shape;
		}

		let seconds = bucket.dialogue + bucket.action + bucket.structure;
		const compression = sequenceCompression(shape.sequence, config);
		if (compression !== 1) {
			montageScenes += 1;
			bucket.dialogue *= compression;
			bucket.action *= compression;
			bucket.structure *= compression;
			bucket.transition *= compression;
			bucket.sceneChange *= compression;
			seconds *= compression;
		} else if (bucket.words > 0) {
			const talkShare = spokenWords / bucket.words;
			const ceiling = config.structure.sparseSceneTalkShare;
			const paragraphWords =
				bucket.actionParagraphs === 0 ? 0 : bucket.actionWords / bucket.actionParagraphs;
			const sparseness =
				paragraphWords === 0
					? 0
					: Math.max(0, 1 - paragraphWords / config.structure.sparseSceneDenseParagraphWords);
			if (talkShare < ceiling && sparseness > 0) {
				const hold =
					1 + (config.structure.sparseSceneHold - 1) * (1 - talkShare / ceiling) * sparseness;
				const added = bucket.action * (hold - 1);
				bucket.action += added;
				bucket.silent += added;
				seconds += added;
				if (bucket.speeches === 0) silentScenes += 1;
			}
		}

		if (seconds > 0 && seconds < config.structure.minimumSceneSeconds) {
			const added = config.structure.minimumSceneSeconds - seconds;
			bucket.structure += added;
			bucket.sceneChange += added;
			seconds = config.structure.minimumSceneSeconds;
		}

		totals.dialogue += bucket.dialogue;
		totals.action += bucket.action;
		totals.structure += bucket.structure;
		totals.transition += bucket.transition;
		totals.sceneChange += bucket.sceneChange;
		totals.silent += bucket.silent;
		totals.words += bucket.words;
		totals.speeches += bucket.speeches;
		totals.beats += bucket.beats;
		totals.descriptiveSentences += bucket.descriptiveSentences;
		totals.actionSentences += bucket.actionSentences;
		totals.pages += bucket.pages;

		if (heading !== null || seconds > 0) {
			sceneTimings.push({
				sceneId,
				heading: heading ?? 'Opening',
				index,
				seconds: round(seconds * scale),
				dialogueSeconds: round(bucket.dialogue * scale),
				actionSeconds: round(bucket.action * scale),
				structureSeconds: round(bucket.structure * scale),
				words: bucket.words,
				intensity: bucket.pages > 0 ? round((seconds * scale) / bucket.pages) : 0,
				sequence: shape.sequence,
				silent: bucket.speeches === 0 && bucket.words > 0
			});
		}
	}

	if (derived.length === 0) addScene(live, null, null, 0);
	else {
		const claimed = new Set<string>();
		const preamble: ScreenplayElement[] = [];
		const firstSceneIds = new Set(derived[0].elementIds);
		for (const element of live) {
			if (firstSceneIds.has(element.id)) break;
			preamble.push(element);
			claimed.add(element.id);
		}
		if (preamble.length > 0) addScene(preamble, null, null, 0);
		derived.forEach((scene, index) => {
			const members: ScreenplayElement[] = [];
			for (const id of scene.elementIds) {
				const element = byId.get(id);
				if (!element || claimed.has(id)) continue;
				members.push(element);
				claimed.add(id);
			}
			addScene(members, scene.heading, scene.id, index + (preamble.length > 0 ? 1 : 0));
		});
		const orphans = live.filter((element) => !claimed.has(element.id));
		if (orphans.length > 0) addScene(orphans, null, null, sceneTimings.length);
	}

	const totalSeconds = (totals.dialogue + totals.action + totals.structure) * scale;
	const minutes = totalSeconds > 0 ? Math.max(1, Math.round(totalSeconds / 60)) : 0;
	const dialogueSeconds = totals.dialogue * scale;
	const actionSeconds = totals.action * scale;
	const structureSeconds = totals.structure * scale;
	const minutesExact = totalSeconds / 60;
	const dialogueShare = totalSeconds === 0 ? 0 : dialogueSeconds / totalSeconds;
	const actionShare = totalSeconds === 0 ? 0 : actionSeconds / totalSeconds;
	const descriptiveShare =
		totals.actionSentences === 0 ? 0 : totals.descriptiveSentences / totals.actionSentences;
	const sceneCount = derived.length;
	const averageSceneSeconds = sceneCount === 0 ? 0 : totalSeconds / sceneCount;
	const ratioToPageRule = pages === 0 ? 1 : totalSeconds / (pages * 60);
	const paceReading = readPace({
		ratioToPageRule,
		averageSceneSeconds,
		dialogueShare,
		actionShare,
		descriptiveShare
	});
	const confidence = confidenceFor(
		{ pages, sceneCount, sceneTimings, dialogueShare, document },
		config
	);
	const spread =
		config.confidence.spreadAtFullConfidence +
		(1 - confidence) *
			(config.confidence.spreadAtZeroConfidence - config.confidence.spreadAtFullConfidence);
	const estimatedActs = minutes === 0 ? 0 : minutes >= 150 ? 5 : minutes >= 70 ? 3 : 1;
	const actReading = buildActs(sceneTimings, totalSeconds, estimatedActs, actBreakScenes);
	const ranked = [...sceneTimings].sort((a, b) => a.seconds - b.seconds);
	const byIntensity = [...sceneTimings]
		.filter((scene) => scene.intensity > 0)
		.sort((a, b) => a.intensity - b.intensity);
	const components: RuntimeComponent[] = (
		[
			['Dialogue', dialogueSeconds],
			['Action', actionSeconds],
			['Scene changes', totals.sceneChange * scale],
			['Transitions', totals.transition * scale],
			[
				'Other structure',
				Math.max(0, structureSeconds - (totals.sceneChange + totals.transition) * scale)
			]
		] as [string, number][]
	).map(([label, seconds]) => ({
		label,
		seconds: round(seconds),
		share: totalSeconds === 0 ? 0 : seconds / totalSeconds
	}));

	return {
		minutes,
		totalSeconds: round(totalSeconds),
		rangeMinutes: {
			low: Math.max(0, Math.floor(minutes * (1 - spread))),
			high: Math.ceil(minutes * (1 + spread))
		},
		confidence,
		pace: paceReading.pace,
		paceCopy: paceReading.copy,
		genre: genreGuess.genre,
		genreConfidence: round(genreGuess.confidence, 2),
		components,
		scenes: sceneTimings,
		dialogueSeconds: round(dialogueSeconds),
		actionSeconds: round(actionSeconds),
		transitionSeconds: round(totals.transition * scale),
		sceneChangeSeconds: round(totals.sceneChange * scale),
		silentSeconds: round(totals.silent * scale),
		words: totalWords,
		dialogueWords,
		actionWords,
		dialogueDensity: totalWords === 0 ? 0 : dialogueWords / totalWords,
		actionDensity: totalWords === 0 ? 0 : actionWords / totalWords,
		sceneCount,
		pages,
		speeches: totals.speeches,
		actionBeats: totals.beats,
		averageSceneSeconds: round(averageSceneSeconds),
		averageDialogueWordsPerMinute:
			dialogueSeconds === 0 ? 0 : round(dialogueWords / (dialogueSeconds / 60)),
		averageActionBeatsPerMinute:
			actionSeconds === 0 ? 0 : round(totals.beats / (actionSeconds / 60), 2),
		pagesPerMinute: minutesExact === 0 ? 0 : round(pages / minutesExact, 2),
		wordsPerMinute: minutesExact === 0 ? 0 : round(totalWords / minutesExact),
		scenesPerMinute: minutesExact === 0 ? 0 : round(sceneCount / minutesExact, 2),
		estimatedActs,
		longestScene: ranked.at(-1) ?? null,
		shortestScene: ranked[0] ?? null,
		fastestScene: byIntensity[0] ?? null,
		slowestScene: byIntensity.at(-1) ?? null,
		montageScenes,
		silentScenes,
		pageRuleMinutes: pages,
		ratioToPageRule: round(ratioToPageRule, 3),
		acts: actReading.acts,
		actsAreExplicit: actReading.explicit
	};
}

interface ConfidenceInput {
	pages: number;
	sceneCount: number;
	sceneTimings: SceneTiming[];
	dialogueShare: number;
	document: ScriptDocument;
}

/**
 * Confidence is about how much evidence exists, not how good the script is.
 *
 * A two-page fragment cannot support a tight estimate however it is written; a
 * hundred-page feature with ordinary scene lengths and a normal mix of speech
 * and action can. It falls when the script is short, when its scenes are too
 * uniform or too strange to price, and when it contains the kinds of writing the
 * model is least sure about: enormous unbroken speeches, scenes of two seconds,
 * scenes of ten minutes.
 */
function confidenceFor(input: ConfidenceInput, config: RuntimeConfig): number {
	const weights = config.confidence;
	const lengthSignal = Math.min(1, input.pages / weights.fullConfidencePages);
	const structureSignal = Math.min(1, input.sceneCount / weights.fullConfidenceScenes);
	const mixSignal = 1 - Math.min(1, Math.abs(input.dialogueShare - 0.5) / 0.5) * 0.4;
	const irregular = input.sceneTimings.filter(
		(scene) => scene.seconds < weights.shortSceneSeconds || scene.seconds > weights.longSceneSeconds
	).length;
	const irregularShare =
		input.sceneTimings.length === 0 ? 0 : irregular / input.sceneTimings.length;
	const regularitySignal = 1 - Math.min(1, irregularShare / weights.irregularShareCeiling);
	const hugeSpeeches = input.document.elements.filter(
		(element) =>
			!element.archived &&
			element.type === 'dialogue' &&
			countWords(element.text) > weights.hugeSpeechWords
	).length;
	const speechPenalty = Math.min(0.15, hugeSpeeches * 0.05);
	const raw =
		0.34 * lengthSignal + 0.24 * structureSignal + 0.18 * mixSignal + 0.24 * regularitySignal;
	const bounded = Math.min(weights.ceiling, Math.max(weights.floor, raw - speechPenalty));
	return Math.round(bounded * 100) / 100;
}

/** "1 h 52 m" past an hour, "48 min" below it. */
export function formatRuntime(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`;
}

/**
 * A span of screen time, in the largest unit that does not round it away.
 *
 * Minutes below one round to "0 min", which is how a forty-second act came to
 * read as nothing at all beside a headline that said the film ran a minute. Two
 * places printing the same span in different words is how a panel contradicts
 * itself, so everything that shows a duration comes through here.
 */
export function formatScreenTime(seconds: number): string {
	return seconds < 60 ? `${Math.round(seconds)}s` : formatRuntime(Math.round(seconds / 60));
}
