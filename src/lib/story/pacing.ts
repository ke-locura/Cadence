import {
	deriveSceneRanges,
	deriveScenes,
	estimateElementPages,
	sceneRuntimeBuckets,
	type DerivedScene,
	type ScriptDocument
} from '$lib/screenplay';

/**
 * Pacing telemetry.
 *
 * The runtime engine already knows how long the screenplay plays. This turns
 * that into a shape a writer can look at: what each scene costs, how dense it
 * is, and how it sits against the scenes around it.
 *
 * Two rules of description.
 *
 * Nothing here says a scene is too slow or too fast. Pacing is a choice, and a
 * tool that scores it would be arguing with the writer about their own film.
 * The vocabulary is descriptive - dialogue-heavy, higher density, long scene -
 * and every label is accompanied by the number it came from.
 *
 * Every second is priced by `sceneRuntimeBuckets`, the same function the
 * runtime panel sums. There is no second pacing model.
 */

export interface ScenePacing {
	sceneId: string;
	headingElementId: string;
	number: number;
	heading: string;
	location: string | null;
	timeOfDay: string | null;
	characters: string[];
	page: number;
	pages: number;
	seconds: number;
	dialogueSeconds: number;
	actionSeconds: number;
	structureSeconds: number;
	words: number;
	dialogueWords: number;
	actionWords: number;
	/** Share of the scene's words that are spoken, 0 to 1. */
	dialogueShare: number;
	actionShare: number;
	/** Words per minute of screen time. Speech density, not typing speed. */
	wordsPerMinute: number;
	/** This scene's seconds divided by the script's mean scene seconds. */
	relativeToMean: number;
	/** Cumulative seconds at the end of this scene, for the timeline. */
	elapsedSeconds: number;
	montage: boolean;
	silent: boolean;
	/** Descriptive labels, never judgements. */
	labels: string[];
}

export interface PacingProfile {
	scenes: ScenePacing[];
	totalSeconds: number;
	meanSceneSeconds: number;
	medianSceneSeconds: number;
	longestSceneId: string | null;
	shortestSceneId: string | null;
	dialogueShare: number;
	actionShare: number;
}

const EMPTY: PacingProfile = {
	scenes: [],
	totalSeconds: 0,
	meanSceneSeconds: 0,
	medianSceneSeconds: 0,
	longestSceneId: null,
	shortestSceneId: null,
	dialogueShare: 0,
	actionShare: 0
};

function labelsFor(scene: ScenePacing): string[] {
	const labels: string[] = [];
	if (scene.montage) labels.push('Montage');
	if (scene.silent) labels.push('Wordless');
	if (scene.dialogueShare >= 0.7) labels.push('Dialogue-heavy');
	else if (scene.actionShare >= 0.7) labels.push('Action-heavy');
	else if (scene.words > 0) labels.push('Mixed');
	if (scene.relativeToMean >= 1.6) labels.push('Long scene');
	else if (scene.relativeToMean > 0 && scene.relativeToMean <= 0.5) labels.push('Short scene');
	if (scene.wordsPerMinute >= 190) labels.push('Higher density');
	else if (scene.wordsPerMinute > 0 && scene.wordsPerMinute <= 120) labels.push('Lower density');
	return labels;
}

/**
 * Build the per-scene pacing profile for a screenplay.
 *
 * Returns an empty profile rather than throwing for a document with no scenes,
 * so the panel can render before anything has been written.
 */
export function buildPacingProfile(document: ScriptDocument): PacingProfile {
	const pages = estimateElementPages(document);
	const derived = deriveScenes(document, pages);
	if (derived.length === 0) return EMPTY;

	const ranges = deriveSceneRanges(document);
	const rangeById = new Map(ranges.map((range) => [range.id, range]));

	const priced = derived.map((scene: DerivedScene) => {
		const elements = rangeById.get(scene.id)?.elements ?? [];
		const buckets = sceneRuntimeBuckets(elements, scene.heading);
		const lastElementId = elements.at(-1)?.id;
		const endPage = lastElementId ? (pages.get(lastElementId) ?? scene.page) : scene.page;
		return { scene, buckets, endPage };
	});

	const totalSeconds = priced.reduce((sum, entry) => sum + entry.buckets.seconds, 0);
	const meanSceneSeconds = totalSeconds / priced.length;
	const sorted = priced.map((entry) => entry.buckets.seconds).sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	const medianSceneSeconds =
		sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];

	let elapsed = 0;
	let dialogueSeconds = 0;
	let actionSeconds = 0;

	const scenes: ScenePacing[] = priced.map(({ scene, buckets, endPage }) => {
		elapsed += buckets.seconds;
		dialogueSeconds += buckets.dialogue;
		actionSeconds += buckets.action;
		const minutes = buckets.seconds / 60;
		const entry: ScenePacing = {
			sceneId: scene.id,
			headingElementId: scene.headingElementId,
			number: scene.number,
			heading: scene.heading,
			location: scene.location,
			timeOfDay: scene.timeOfDay,
			characters: [...scene.characters],
			page: scene.page,
			pages: Math.max(1, endPage - scene.page + 1),
			seconds: Math.round(buckets.seconds * 10) / 10,
			dialogueSeconds: Math.round(buckets.dialogue * 10) / 10,
			actionSeconds: Math.round(buckets.action * 10) / 10,
			structureSeconds: Math.round(buckets.structure * 10) / 10,
			words: buckets.words,
			dialogueWords: buckets.dialogueWords,
			actionWords: buckets.actionWords,
			dialogueShare: buckets.words === 0 ? 0 : buckets.dialogueWords / buckets.words,
			actionShare: buckets.words === 0 ? 0 : buckets.actionWords / buckets.words,
			wordsPerMinute: minutes <= 0 ? 0 : Math.round(buckets.words / minutes),
			relativeToMean: meanSceneSeconds === 0 ? 0 : buckets.seconds / meanSceneSeconds,
			elapsedSeconds: Math.round(elapsed),
			montage: buckets.montage,
			silent: buckets.silent,
			labels: []
		};
		entry.labels = labelsFor(entry);
		return entry;
	});

	const longest = scenes.reduce<ScenePacing | null>(
		(best, scene) => (best === null || scene.seconds > best.seconds ? scene : best),
		null
	);
	const shortest = scenes.reduce<ScenePacing | null>(
		(best, scene) => (best === null || scene.seconds < best.seconds ? scene : best),
		null
	);

	return {
		scenes,
		totalSeconds: Math.round(totalSeconds),
		meanSceneSeconds: Math.round(meanSceneSeconds * 10) / 10,
		medianSceneSeconds: Math.round(medianSceneSeconds * 10) / 10,
		longestSceneId: longest?.sceneId ?? null,
		shortestSceneId: shortest?.sceneId ?? null,
		dialogueShare: totalSeconds === 0 ? 0 : dialogueSeconds / totalSeconds,
		actionShare: totalSeconds === 0 ? 0 : actionSeconds / totalSeconds
	};
}

/** "1m 42s", or "42s" under a minute. The unit a scene is discussed in. */
export function formatSceneSeconds(seconds: number): string {
	const whole = Math.max(0, Math.round(seconds));
	if (whole < 60) return `${whole}s`;
	return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, '0')}s`;
}

/** "00:04:12", for a position on a timeline rather than a duration. */
export function formatTimecode(seconds: number): string {
	const whole = Math.max(0, Math.round(seconds));
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor((whole % 3600) / 60);
	const rest = whole % 60;
	return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export interface PacingComparisonRow {
	sceneId: string;
	heading: string;
	number: number | null;
	previousSeconds: number | null;
	currentSeconds: number | null;
	deltaSeconds: number;
}

export interface PacingComparison {
	rows: PacingComparisonRow[];
	previousTotalSeconds: number;
	currentTotalSeconds: number;
	previousSceneCount: number;
	currentSceneCount: number;
}

/**
 * Compare two drafts scene by scene.
 *
 * Matched by stable scene id, so a rewritten scene shows as a change in its
 * own runtime rather than as one scene vanishing and another appearing. Scenes
 * present in only one draft are reported with a null on the missing side, which
 * is the honest reading of "this did not exist then".
 */
export function comparePacing(previous: ScriptDocument, current: ScriptDocument): PacingComparison {
	const before = buildPacingProfile(previous);
	const after = buildPacingProfile(current);
	const beforeById = new Map(before.scenes.map((scene) => [scene.sceneId, scene]));
	const afterById = new Map(after.scenes.map((scene) => [scene.sceneId, scene]));

	const rows: PacingComparisonRow[] = [];
	for (const scene of after.scenes) {
		const past = beforeById.get(scene.sceneId) ?? null;
		rows.push({
			sceneId: scene.sceneId,
			heading: scene.heading,
			number: scene.number,
			previousSeconds: past ? past.seconds : null,
			currentSeconds: scene.seconds,
			deltaSeconds: Math.round(scene.seconds - (past?.seconds ?? 0))
		});
	}
	for (const scene of before.scenes) {
		if (afterById.has(scene.sceneId)) continue;
		rows.push({
			sceneId: scene.sceneId,
			heading: scene.heading,
			number: null,
			previousSeconds: scene.seconds,
			currentSeconds: null,
			deltaSeconds: -Math.round(scene.seconds)
		});
	}

	return {
		rows,
		previousTotalSeconds: before.totalSeconds,
		currentTotalSeconds: after.totalSeconds,
		previousSceneCount: before.scenes.length,
		currentSceneCount: after.scenes.length
	};
}
