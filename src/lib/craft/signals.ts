// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Recovered verbatim from a single SSR region, which is why signal extraction and
// milestone detection share this file rather than sitting in separate modules.

/**
 * Turning a project and its screenplay into the handful of facts inference needs.
 *
 * The only module in the craft layer that knows what a `ScriptDocument` is.
 * Everything downstream sees `CraftSignals`, so a change to the screenplay
 * schema stops here instead of travelling through the rules, the milestones,
 * the insights and the components behind it.
 *
 * One pass over the elements, no sorting and no grouping. This runs behind a
 * text editor on a debounce, and an extractor that re-derived scenes would put
 * work proportional to the screenplay on the same thread as the next keystroke.
 */

import { isDialogue, isSceneHeading } from '$lib/screenplay/guards';
import { estimatePageCount } from '$lib/screenplay/pagination';
import type { ScriptDocument } from '$lib/screenplay/types';
import { countWords } from '$lib/screenplay/words';
import { STAGE_THRESHOLDS } from './production-stage';
import { STAGE_LABELS, type ProductionStage } from './stages';
import {
	isWriterEarned,
	type CraftLogEntry,
	type CraftSessionSummary,
	type CraftSignals,
	type CraftSource,
	type DraftBaseline,
	type Milestone,
	type MilestoneClass
} from './types';

export interface ReadCraftSignalsInput {
	document: ScriptDocument;
	title: string;
	description?: string;
	/** Passed when the caller has already paginated, to avoid doing it twice. */
	knownPageCount?: number;
	sessionCount?: number;
	isLocked?: boolean;
	isCompleted?: boolean;
	draftBaseline?: DraftBaseline | null;
	recentSessions?: CraftSessionSummary[];
}

/**
 * The title-page fields a screenplay needs before it can go out.
 *
 * Title and authorship are the minimum any production office expects; the draft
 * date is what tells a reader which version they are holding, and its absence is
 * the single most common reason a script comes back.
 */
const REQUIRED_TITLE_PAGE_FIELDS = ['title', 'draft_date'];
const AUTHOR_FIELDS = ['author', 'credit'];

/** Placeholder titles do not count as the writer having named anything. */
const UNTITLED = /^\s*(untitled|new project|new screenplay)?\s*$/i;

function ratio(part: number, whole: number): number {
	if (whole <= 0 || !Number.isFinite(whole) || !Number.isFinite(part)) return 0;
	return Math.max(0, Math.min(1, part / whole));
}

function counted(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

/**
 * Read a project's craft signals.
 *
 * Everything divided is divided here, once, and clamped. An empty screenplay has
 * no words, and `0 / 0` is `NaN` - which does not throw, it silently makes every
 * threshold unreachable and stops a writer's stage advancing for a reason
 * nothing reports.
 */
export function readCraftSignals(input: ReadCraftSignalsInput): CraftSignals {
	const { document } = input;
	let dialogueWords = 0;
	let actionWords = 0;
	let sceneCount = 0;
	let outlinedSceneCount = 0;
	let proseOutlineSceneCount = 0;
	let openRevisionMarks = 0;
	let lockedSceneNumbers = 0;
	const revisionColours = new Set<string>();
	const titlePageFields = new Set<string>();
	/** Scene ids that have at least one line of screenplay under the heading. */
	const scenesWithContent = new Set<string>();
	/** Content written before any heading still belongs to the screenplay. */
	let hasUnattributedContent = false;

	for (const element of document.elements) {
		if (element.archived) continue;
		const colour = element.formatting.revisionColor;
		if (typeof colour === 'string' && colour.trim().length > 0) revisionColours.add(colour);
		if (isSceneHeading(element)) {
			sceneCount += 1;
			if (element.metadata.sceneNumberLocked) lockedSceneNumbers += 1;
			const outline =
				`${element.metadata.summary ?? ''} ${element.metadata.cardNotes ?? ''}`.trim();
			if (outline.length > 0) {
				outlinedSceneCount += 1;
				if (countWords(outline) >= STAGE_THRESHOLDS.treatmentProseWords) {
					proseOutlineSceneCount += 1;
				}
			}
			continue;
		}
		if (element.type === 'title_page_field') {
			if (element.text.trim().length > 0) titlePageFields.add(element.metadata.field);
			continue;
		}
		if (element.type === 'note') {
			if (element.metadata.noteKind === 'revision') openRevisionMarks += 1;
			continue;
		}
		if (!(isDialogue(element) || element.type === 'action' || element.type === 'shot')) continue;
		const words = countWords(element.text);
		if (isDialogue(element)) dialogueWords += words;
		else actionWords += words;
		if (words === 0) continue;
		if (element.sceneId) scenesWithContent.add(element.sceneId);
		else hasUnattributedContent = true;
	}

	const bodyWords = dialogueWords + actionWords;
	const pageCount = counted(input.knownPageCount ?? estimatePageCount(document));
	const storyContext = document.metadata.drafting?.storyContext ?? '';
	const logline = `${input.description ?? ''} ${storyContext}`.trim();

	return {
		hasTitle: !UNTITLED.test(input.title),
		hasLogline: logline.length > 0,
		sceneCount,
		outlinedSceneCount,
		proseOutlineSceneCount,
		scenesWithContent:
			scenesWithContent.size + (hasUnattributedContent && sceneCount === 0 ? 1 : 0),
		pageCount,
		dialogueRatio: ratio(dialogueWords, bodyWords),
		actionRatio: ratio(actionWords, bodyWords),
		titlePageComplete:
			REQUIRED_TITLE_PAGE_FIELDS.every((field) => titlePageFields.has(field)) &&
			AUTHOR_FIELDS.some((field) => titlePageFields.has(field)),
		sceneNumbersLocked: sceneCount > 0 && lockedSceneNumbers === sceneCount,
		revisionColoursActive: revisionColours.size,
		openRevisionMarks,
		sessionCount: counted(input.sessionCount),
		isLocked: input.isLocked === true,
		isCompleted: input.isCompleted === true,
		draftBaseline: input.draftBaseline ?? null,
		recentSessions: input.recentSessions ?? []
	};
}

interface MilestoneDefinition {
	key: string;
	milestoneClass: MilestoneClass;
	title: string;
	earned: (signals: CraftSignals) => boolean;
}

/** Page counts worth recording, and nothing between them. */
const PAGE_MILESTONES = [10, 25, 50, 100];
/** Scene counts worth recording. */
const SCENE_MILESTONES = [50];
const ACT_ONE_PAGES = 25;
const ACT_ONE_SCENES = 5;

/**
 * The silent and quiet milestones.
 *
 * Major ones are not here: they are the arrival of a stage, and are derived from
 * the ladder in `stageMilestone` so that there is exactly one definition of what
 * "First Draft Complete" means and it is the same one the stage pill shows.
 */
const DEFINITIONS: MilestoneDefinition[] = [
	{
		key: 'first-scene',
		milestoneClass: 'silent',
		title: 'First Scene',
		earned: (s) => s.sceneCount >= 1
	},
	...PAGE_MILESTONES.map<MilestoneDefinition>((pages) => ({
		key: `pages-${pages}`,
		milestoneClass: 'silent',
		title: `${pages} Pages`,
		earned: (s) => s.pageCount >= pages
	})),
	...SCENE_MILESTONES.map<MilestoneDefinition>((scenes) => ({
		key: `scenes-${scenes}`,
		milestoneClass: 'silent',
		title: `Scene ${scenes} Reached`,
		earned: (s) => s.sceneCount >= scenes
	})),
	{
		key: 'outline-complete',
		milestoneClass: 'silent',
		title: 'Outline Complete',
		earned: (s) => s.sceneCount > 0 && s.outlinedSceneCount >= s.sceneCount
	},
	{
		key: 'revision-colours-in-use',
		milestoneClass: 'silent',
		title: 'Revision Pages Issued',
		earned: (s) => s.revisionColoursActive > 0
	},
	{
		key: 'act-one-complete',
		milestoneClass: 'quiet',
		title: 'Act One Complete',
		earned: (s) => s.pageCount >= ACT_ONE_PAGES && s.sceneCount >= ACT_ONE_SCENES
	}
];

/**
 * The stages that announce themselves, and how loudly.
 *
 * Four majors, exactly as specified, and they are the only four. Reaching a
 * stage not listed here changes the pill on the project card and writes a line
 * in the log, which is the right amount of noise for "your outline became a beat
 * sheet".
 */
const STAGE_MILESTONE_CLASS: Partial<Record<ProductionStage, MilestoneClass>> = {
	'beat-sheet': 'quiet',
	treatment: 'quiet',
	'first-draft': 'major',
	'second-draft': 'quiet',
	rewrite: 'quiet',
	polish: 'quiet',
	'production-draft': 'major',
	'locked-script': 'major',
	completed: 'major'
};

/** The wording each stage arrives with. Statements, not congratulations. */
const STAGE_MILESTONE_TITLES: Partial<Record<ProductionStage, string>> = {
	'first-draft': 'First Draft Complete',
	'production-draft': 'Production Draft Ready',
	'locked-script': 'Locked Script',
	completed: 'Completed Screenplay'
};

export function stageMilestoneKey(stage: ProductionStage): string {
	return `stage:${stage}`;
}

function stageMilestone(
	stage: ProductionStage,
	occurredAt: string,
	source: CraftSource
): Milestone | null {
	const milestoneClass = STAGE_MILESTONE_CLASS[stage];
	if (!milestoneClass) return null;
	return {
		key: stageMilestoneKey(stage),
		milestoneClass,
		title: STAGE_MILESTONE_TITLES[stage] ?? `${STAGE_LABELS[stage]} Reached`,
		occurredAt,
		source,
		stage
	};
}

export interface CheckMilestonesInput {
	signals: CraftSignals;
	craftLog: CraftLogEntry[];
	stagesReached?: ProductionStage[];
	source?: CraftSource;
	now?: string;
}

/**
 * Every milestone that has just become true and was not true before.
 *
 * Pure: it reads the log rather than writing it, and returns what the caller
 * should append. That is what makes it testable without a database and what
 * makes "detect once per project" a property of the data rather than of the
 * order in which somebody happened to call things.
 */
export function checkMilestones(input: CheckMilestonesInput): Milestone[] {
	const occurredAt = input.now ?? new Date().toISOString();
	const source = input.source ?? 'writing';
	const recorded = new Set(input.craftLog.map((entry) => entry.milestoneKey));
	const found: Milestone[] = [];

	for (const stage of input.stagesReached ?? []) {
		const milestone = stageMilestone(stage, occurredAt, source);
		if (!milestone || recorded.has(milestone.key)) continue;
		recorded.add(milestone.key);
		found.push(milestone);
	}

	for (const definition of DEFINITIONS) {
		if (recorded.has(definition.key)) continue;
		if (!definition.earned(input.signals)) continue;
		recorded.add(definition.key);
		found.push({
			key: definition.key,
			milestoneClass: definition.milestoneClass,
			title: definition.title,
			occurredAt,
			source
		});
	}

	return found;
}

export function toLogEntry(milestone: Milestone): CraftLogEntry {
	return {
		milestoneKey: milestone.key,
		milestoneClass: milestone.milestoneClass,
		occurredAt: milestone.occurredAt
	};
}

/** Rarest first, so a burst of work is announced by the thing that matters. */
const CLASS_RANK: Record<MilestoneClass, number> = {
	major: 0,
	quiet: 1,
	silent: 2
};

export function bySignificance(a: Milestone, b: Milestone): number {
	return CLASS_RANK[a.milestoneClass] - CLASS_RANK[b.milestoneClass];
}

/**
 * The milestones that may reach the screen, rarest first.
 *
 * Silent ones never do, by definition. Neither does anything the writer did not
 * earn: a screenplay that arrives by import crosses the same thresholds without
 * anybody having written a word.
 */
export function presentable(milestones: Milestone[]): Milestone[] {
	return milestones
		.filter(
			(milestone) => milestone.milestoneClass !== 'silent' && isWriterEarned(milestone.source)
		)
		.sort(bySignificance);
}

/** Every definition, for the dashboard's log and for tests. */
const MILESTONE_TITLES = new Map<string, string>([
	...DEFINITIONS.map<[string, string]>((definition) => [definition.key, definition.title]),
	...Object.keys(STAGE_MILESTONE_CLASS).map<[string, string]>((stage) => {
		const key = stage as ProductionStage;
		return [stageMilestoneKey(key), STAGE_MILESTONE_TITLES[key] ?? `${STAGE_LABELS[key]} Reached`];
	})
]);

/** Names a logged milestone for display. Unknown keys read as themselves. */
export function milestoneTitle(key: string): string {
	return MILESTONE_TITLES.get(key) ?? key;
}

// RECOVERY GAP: the bundle ends this region with a bare
// `DEFINITIONS.map(({ key, milestoneClass, title }) => ({ key, milestoneClass, title }))`
// whose assignment was tree-shaken away. An exported catalogue of the definitions
// existed here; its name is not recoverable, so nothing is invented in its place.
