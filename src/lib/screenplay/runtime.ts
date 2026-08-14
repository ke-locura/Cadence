import { deriveScenes } from './derive';
import { isDialogue } from './guards';
import { estimateElementPages, estimatePageCount } from './pagination';
import { countWords } from './words';
import type { ScreenplayElement, ScriptDocument } from './types';

/**
 * Screen-time estimation.
 *
 * The industry rule of thumb is one page per minute. It is a useful average and
 * a poor estimate for any particular script, because a page of rapid dialogue
 * and a page of dense action do not play at the same speed. Two pages of
 * two-hander dialogue can run under ninety seconds; two pages describing a
 * chase can run three minutes.
 *
 * So this estimates time from what is actually on the page. Every element is
 * priced in seconds by its own content, the scene structure applies pacing
 * corrections on top, and the whole thing is calibrated so that an average
 * balanced screenplay still lands near one page per minute. The point is not to
 * beat that average. It is to be right about the scripts that are not average.
 *
 * Every constant below is a stated assumption, not a fitted parameter. They are
 * legible on purpose so a writer who disagrees can see exactly what to argue
 * with.
 */

/** Spoken dialogue, in words per minute, at ordinary dramatic delivery. */
const DIALOGUE_WORDS_PER_MINUTE = 145;

/**
 * Action, in words of description per minute of screen time.
 *
 * Higher than dialogue, which is counter-intuitive until you count a real page.
 * Description runs the full 60-character measure, so a dense page of action
 * holds roughly 300 words where a page of dialogue holds about 140. That page
 * of action plays around eighty seconds. Both facts together give ~220 words
 * per minute: action is quicker per *word* while still slower per *page*,
 * which is exactly the effect the one-page-per-minute rule misses.
 */
const ACTION_WORDS_PER_MINUTE = 220;

/** A parenthetical is a directed pause, not spoken text. */
const PARENTHETICAL_SECONDS = 0.7;

/** The beat a cut buys, before the next scene establishes itself. */
const SCENE_ESTABLISH_SECONDS = 1.9;

/** A marked transition (DISSOLVE TO, SMASH CUT) is a deliberate held beat. */
const TRANSITION_SECONDS = 1.4;

/** A specified shot is a held frame the reader is being asked to see. */
const SHOT_SECONDS = 1.8;

/**
 * Montages compress: a sequence listed as six images plays much faster than the
 * same six images written as six scenes. Detected from the heading, then the
 * whole scene is scaled down.
 */
const MONTAGE_COMPRESSION = 0.62;
const MONTAGE_PATTERN = /\b(?:montage|series of shots|intercut)\b/iu;

/**
 * A wordless scene that is also *sparse* plays far longer than it reads: "She
 * watches the road. Nothing comes." is eight words and can hold for half a
 * minute.
 *
 * The sparseness condition matters. Dense wordless action is already priced
 * correctly by `ACTION_WORDS_PER_MINUTE`, so expanding every dialogue-free
 * scene would count the same slowness twice and push a pure action script far
 * past any believable runtime.
 */
const SILENT_SCENE_EXPANSION = 1.35;
const SILENT_SCENE_MAX_WORDS = 60;

/** Very short scenes carry proportionally more cut overhead than long ones. */
const SHORT_SCENE_SECONDS = 12;

export type RuntimePace = 'brisk' | 'balanced' | 'measured';

export interface RuntimeBreakdownEntry {
	label: string;
	seconds: number;
	/** Share of total screen time, 0 to 1. */
	share: number;
}

/**
 * One scene's priced screen time, before it is summed into a total.
 *
 * Extracted so the pacing telemetry can ask what a single scene costs without
 * a second implementation of the same arithmetic. A pacing curve that
 * disagreed with the runtime panel about how long a scene plays would be worse
 * than no curve at all, so there is exactly one place that decides.
 */
export interface SceneRuntimeBuckets {
	dialogue: number;
	action: number;
	structure: number;
	/** Everything above, summed. */
	seconds: number;
	words: number;
	dialogueWords: number;
	actionWords: number;
	montage: boolean;
	silent: boolean;
}

export interface RuntimeEstimate {
	/** Best estimate in whole minutes, excluding titles and credits. */
	minutes: number;
	/** The same estimate before rounding, for comparisons that rounding would hide. */
	totalSeconds: number;
	/** Lower and upper bound in whole minutes. */
	rangeMinutes: { low: number; high: number };
	/** 0 to 1. How much the script's own signal supports the estimate. */
	confidence: number;
	pace: RuntimePace;
	/** Words of dialogue as a share of all words, 0 to 1. */
	dialogueDensity: number;
	/** Words of action as a share of all words, 0 to 1. */
	actionDensity: number;
	/** Every word the estimate priced, across all element kinds. */
	words: number;
	scenes: number;
	pages: number;
	averageSceneSeconds: number;
	montageScenes: number;
	silentScenes: number;
	breakdown: RuntimeBreakdownEntry[];
}

/** Seconds a single element contributes, before scene-level pacing is applied. */
function elementSeconds(element: ScreenplayElement): number {
	const words = countWords(element.text);
	switch (element.type) {
		case 'dialogue':
			return (words / DIALOGUE_WORDS_PER_MINUTE) * 60;
		case 'parenthetical':
			return PARENTHETICAL_SECONDS;
		case 'action':
			return (words / ACTION_WORDS_PER_MINUTE) * 60;
		case 'shot':
			return SHOT_SECONDS;
		case 'transition':
			return TRANSITION_SECONDS;
		case 'scene_heading':
			return SCENE_ESTABLISH_SECONDS;
		// A character cue is read, not played; act breaks, page breaks, notes and
		// title fields are production apparatus and never reach the screen.
		default:
			return 0;
	}
}

/**
 * Pace compares the estimate against the one-page-per-minute convention, which
 * is exactly the claim the label makes. A ratio below 1 means the script plays
 * faster than its page count suggests.
 */
function paceFor(ratioToPageCount: number): RuntimePace {
	if (ratioToPageCount < 0.9) return 'brisk';
	if (ratioToPageCount > 1.15) return 'measured';
	return 'balanced';
}

export const RUNTIME_PACE_COPY: Record<RuntimePace, string> = {
	brisk: 'Plays faster than its page count. Dialogue-led and quick to cut.',
	balanced: 'Plays close to its page count. Action and dialogue are evenly weighted.',
	measured: 'Plays longer than its page count. Description-led with room to breathe.'
};

/**
 * Confidence is about how much evidence exists, not how good the script is.
 *
 * A two-page fragment cannot support a tight estimate no matter how it is
 * written; a hundred-page feature with a normal mix of dialogue and action can.
 * Three things move it: length, whether scenes are long enough for structure to
 * matter, and whether the dialogue-to-action mix sits near the range the
 * constants above were calibrated against.
 */
function confidenceFor(input: {
	pages: number;
	scenes: number;
	dialogueDensity: number;
	averageSceneSeconds: number;
}): number {
	// Full weight from about 90 pages; a 10-page short tops out much lower.
	const lengthSignal = Math.min(1, input.pages / 90);

	// A script that is all one scene, or all one-line scenes, gives the pacing
	// model very little to work with.
	const structureSignal =
		input.scenes === 0
			? 0
			: Math.min(1, input.averageSceneSeconds / 45) * Math.min(1, input.scenes / 12);

	// Calibration is strongest around a 50/50 mix. Pure dialogue or pure action
	// is estimable but further from where the constants were fitted.
	const mixSignal = 1 - Math.min(1, Math.abs(input.dialogueDensity - 0.5) / 0.5) * 0.45;

	const raw = 0.46 * lengthSignal + 0.32 * structureSignal + 0.22 * mixSignal;
	// Never claim certainty, and never claim nothing: even a fragment has a page
	// count. Clamped to a band a writer can reason about.
	return Math.round(Math.min(0.96, Math.max(0.35, raw)) * 100) / 100;
}

function round(value: number): number {
	return Math.round(value * 10) / 10;
}

/**
 * Price one scene, applying its own pacing multipliers.
 *
 * Pure, and the single authority on what a scene costs. `estimateRuntime` sums
 * these; the pacing telemetry reads them one at a time. Neither is allowed its
 * own copy of the rules.
 */
export function sceneRuntimeBuckets(
	members: readonly ScreenplayElement[],
	heading: string | null
): SceneRuntimeBuckets {
	let dialogue = 0;
	let action = 0;
	let structure = 0;
	let hasDialogue = false;
	let sceneWords = 0;
	let dialogueWords = 0;
	let actionWords = 0;

	for (const element of members) {
		if (element.archived) continue;
		const seconds = elementSeconds(element);
		const words = countWords(element.text);
		sceneWords += words;
		if (element.type === 'dialogue' || element.type === 'parenthetical') {
			dialogue += seconds;
			if (element.type === 'dialogue') {
				dialogueWords += words;
				if (words > 0) hasDialogue = true;
			}
		} else if (element.type === 'action') {
			action += seconds;
			actionWords += words;
		} else {
			structure += seconds;
		}
	}

	const played = dialogue + action + structure;
	if (played <= 0) {
		return {
			dialogue: 0,
			action: 0,
			structure: 0,
			seconds: 0,
			words: sceneWords,
			dialogueWords,
			actionWords,
			montage: false,
			silent: false
		};
	}

	let multiplier = 1;
	let montage = false;
	let silent = false;
	if (heading && MONTAGE_PATTERN.test(heading)) {
		multiplier *= MONTAGE_COMPRESSION;
		montage = true;
	} else if (!hasDialogue && sceneWords > 0 && sceneWords <= SILENT_SCENE_MAX_WORDS) {
		// Montage already compresses; a silent montage must not also expand.
		multiplier *= SILENT_SCENE_EXPANSION;
		silent = true;
	}

	// Short scenes pay a fixed cut cost, spread across their buckets so the
	// breakdown stays consistent with the total.
	const overhead = played < SHORT_SCENE_SECONDS ? SHORT_SCENE_SECONDS - played : 0;
	const priced = {
		dialogue: dialogue * multiplier,
		action: action * multiplier,
		structure: structure * multiplier + overhead
	};

	return {
		...priced,
		seconds: priced.dialogue + priced.action + priced.structure,
		words: sceneWords,
		dialogueWords,
		actionWords,
		montage,
		silent
	};
}

/**
 * Estimate screen time for a screenplay, excluding titles and credits.
 *
 * Returns zeroed values for an empty document rather than throwing, so the
 * panel can render before anything has been written.
 */
export function estimateRuntime(
	document: ScriptDocument,
	knownPageCount?: number
): RuntimeEstimate {
	const elementPages = estimateElementPages(document);
	const scenes = deriveScenes(document, elementPages);
	const pages = knownPageCount ?? estimatePageCount(document);

	const elementsById = new Map(document.elements.map((element) => [element.id, element]));
	const live = document.elements.filter((element) => !element.archived);

	let dialogueWords = 0;
	let actionWords = 0;
	let totalWords = 0;
	for (const element of live) {
		const words = countWords(element.text);
		totalWords += words;
		if (isDialogue(element)) dialogueWords += words;
		else if (element.type === 'action') actionWords += words;
	}

	// Bucketed seconds, so the breakdown adds up to the same number as the total.
	const buckets = { dialogue: 0, action: 0, structure: 0 };
	let montageScenes = 0;
	let silentScenes = 0;

	/** Adds one scene's priced buckets to the running totals. */
	function addScene(members: ScreenplayElement[], heading: string | null): void {
		const scene = sceneRuntimeBuckets(members, heading);
		if (scene.seconds <= 0) return;
		if (scene.montage) montageScenes += 1;
		if (scene.silent) silentScenes += 1;
		buckets.dialogue += scene.dialogue;
		buckets.action += scene.action;
		buckets.structure += scene.structure;
	}

	if (scenes.length === 0) {
		// No headings yet: price the elements without any scene-level pacing.
		addScene(live, null);
	} else {
		const claimed = new Set<string>();
		for (const scene of scenes) {
			const members: ScreenplayElement[] = [];
			for (const id of scene.elementIds) {
				const element = elementsById.get(id);
				if (!element) continue;
				members.push(element);
				claimed.add(id);
			}
			addScene(members, scene.heading);
		}
		// Anything before the first scene heading still plays.
		const orphans = live.filter((element) => !claimed.has(element.id));
		if (orphans.length > 0) addScene(orphans, null);
	}

	const totalSeconds = buckets.dialogue + buckets.action + buckets.structure;
	/**
	 * Anything written plays for some length of time, so a script with content
	 * never reports zero. Reporting "0 min" for a page of real work reads as a
	 * broken feature rather than a short script.
	 */
	const minutes = totalSeconds > 0 ? Math.max(1, Math.round(totalSeconds / 60)) : 0;
	/** Kept unrounded so the breakdown and any comparison stay exact. */
	const totalSecondsExact = round(totalSeconds);
	const dialogueDensity = totalWords === 0 ? 0 : dialogueWords / totalWords;
	const actionDensity = totalWords === 0 ? 0 : actionWords / totalWords;
	const averageSceneSeconds = scenes.length === 0 ? 0 : totalSeconds / scenes.length;

	const confidence = confidenceFor({
		pages,
		scenes: scenes.length,
		dialogueDensity,
		averageSceneSeconds
	});

	// The range widens as confidence falls: a ±3% band on a script we are sure
	// about, widening toward ±13% on a fragment.
	const spread = (1 - confidence) * 0.28 + 0.03;
	const rangeMinutes = {
		low: Math.max(0, Math.floor(minutes * (1 - spread))),
		high: Math.ceil(minutes * (1 + spread))
	};

	const breakdown: RuntimeBreakdownEntry[] = (
		[
			{ label: 'Dialogue', seconds: buckets.dialogue },
			{ label: 'Action', seconds: buckets.action },
			{ label: 'Scene structure', seconds: buckets.structure }
		] as const
	).map((entry) => ({
		label: entry.label,
		seconds: round(entry.seconds),
		share: totalSeconds === 0 ? 0 : entry.seconds / totalSeconds
	}));

	return {
		minutes,
		totalSeconds: totalSecondsExact,
		rangeMinutes,
		confidence,
		pace: paceFor(pages === 0 ? 1 : totalSeconds / (pages * 60)),
		dialogueDensity,
		actionDensity,
		words: totalWords,
		scenes: scenes.length,
		pages,
		averageSceneSeconds: round(averageSceneSeconds),
		montageScenes,
		silentScenes,
		breakdown
	};
}

/** "1 h 52 m" past an hour, "48 min" below it. */
export function formatRuntime(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`;
}
