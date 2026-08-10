// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Thresholds and rules recovered verbatim from the SSR bundle.

/**
 * Reading a screenplay's stage off the screenplay.
 *
 * Pure and deterministic by contract: no store, no database, no DOM, no clock,
 * no randomness. The same signals and the same current stage produce the same
 * answer everywhere, which is what makes the rules below arguable rather than
 * merely observable.
 *
 * THREE PROPERTIES THAT MATTER MORE THAN THE RULES THEMSELVES.
 *
 * Progress is monotonic. A writer who cuts forty pages has not gone back to
 * having a treatment, and a screenplay that briefly loses a scene has not
 * un-drafted itself. The ladder only ever moves forward, and the rules are
 * written as "the furthest rung the evidence supports" rather than as a switch.
 *
 * Consent gates the last four rungs. Production Draft, Shooting Draft, Locked
 * Script and Completed are claims about a production, not descriptions of
 * pages. Evidence opens the door; the writer walks through it. Until they do,
 * the stored stage stays where it was.
 *
 * Absence of evidence is not evidence. When nothing matches, the current stage
 * is kept. There is no "unknown" stage and no demotion, because the only thing
 * worse than a system that fails to notice progress is one that announces its
 * confusion by taking progress away.
 */

import {
	PRODUCTION_STAGES,
	furthest,
	isAtLeast,
	requiresConfirmation,
	stageIndex,
	type ProductionStage
} from './stages';
import type { CraftSignals } from './types';

export interface StageAssessment {
	/** The furthest rung the screenplay's evidence supports. */
	evidenced: ProductionStage;
	/** The stage that may be stored, after consent gating. */
	stage: ProductionStage;
	/** A gated stage the evidence has reached and the writer has not answered. */
	awaitingConfirmation: ProductionStage | null;
}

/**
 * Every threshold, named and in one place.
 *
 * A rule and the test that pins it must compare against the same value, or the
 * test is pinning a copy of the rule rather than the rule.
 */
export const STAGE_THRESHOLDS = {
	/** Scenes in order before a list of headings counts as an outline. */
	outlineScenes: 3,
	/** Beats before an outline is broken down far enough to be a beat sheet. */
	beatSheetScenes: 8,
	/** Words in a scene summary before it reads as prose rather than a label. */
	treatmentProseWords: 25,
	/** Outlined scenes carrying prose before the outline is a treatment. */
	treatmentProseScenes: 5,
	/** Share of expected scenes with content that makes a screenplay a draft. */
	firstDraftContentShare: 0.7,
	/**
	 * And enough of it to be a screenplay.
	 *
	 * Not in the original rule, and added because of what the rule does without
	 * it: a writer who types four scene headings with a line under each has 100%
	 * of their scenes written, and would be handed the full-screen overlay - the
	 * rarest moment in the product - for a two-page sketch. That single event
	 * would tell them the whole system is arbitrary.
	 *
	 * Ten pages rather than a feature's eighty, because a short film screenplay
	 * is a real screenplay and this must not be a rule that only features can
	 * satisfy. It is a floor against sketches, not a definition of a feature.
	 */
	firstDraftMinimumPages: 10,
	/** Distinct sessions after a draft exists before it counts as reworked. */
	secondDraftSessions: 2,
	/** Page-count movement from the draft baseline that reads as restructuring. */
	rewritePageDrift: 0.15,
	/** Share of scenes with content before the shape counts as settled. */
	polishContentShare: 0.9,
	/** Words changed in a session that still counts as refinement, not rework. */
	polishSessionWords: 400,
	/** Sessions inspected when deciding whether recent work is refinement. */
	polishSessionWindow: 3
};

function share(part: number, whole: number): number {
	if (whole <= 0 || !Number.isFinite(whole) || !Number.isFinite(part)) return 0;
	return Math.max(0, Math.min(1, part / whole));
}

/**
 * How much the screenplay has moved since it first became a draft.
 *
 * Returns zero without a baseline, so a project that has never been a draft
 * cannot be read as having been restructured.
 */
function pageDrift(signals: CraftSignals): number {
	const baseline = signals.draftBaseline;
	if (!baseline || baseline.pageCount <= 0) return 0;
	return Math.abs(signals.pageCount - baseline.pageCount) / baseline.pageCount;
}

function structureChanged(signals: CraftSignals): boolean {
	const baseline = signals.draftBaseline;
	if (!baseline) return false;
	return (
		signals.sceneCount !== baseline.sceneCount ||
		pageDrift(signals) > STAGE_THRESHOLDS.rewritePageDrift
	);
}

/**
 * Whether the last few sessions were refinements rather than reconstruction.
 *
 * A writer polishing changes lines. A writer rewriting moves scenes. The
 * difference is visible in how much text each session moves, and the window is
 * short deliberately: what matters is what the writer is doing now, not what
 * they were doing a month ago.
 */
function recentWorkIsRefinement(signals: CraftSignals): boolean {
	const recent = signals.recentSessions.slice(0, STAGE_THRESHOLDS.polishSessionWindow);
	if (recent.length === 0) return false;
	return recent.every(
		(session) => session.wordsAdded + session.wordsRemoved <= STAGE_THRESHOLDS.polishSessionWords
	);
}

/**
 * The ladder.
 *
 * Each entry answers one question: has this screenplay done the thing this
 * stage names? They are evaluated independently and the furthest satisfied rung
 * wins, so a rule never has to know what came before it, and adding a stage
 * cannot silently change the meaning of another.
 */
const RULES: Record<ProductionStage, (signals: CraftSignals) => boolean> = {
	concept: () => true,
	premise: (s) => s.hasTitle && s.hasLogline,
	outline: (s) => s.sceneCount >= STAGE_THRESHOLDS.outlineScenes,
	'beat-sheet': (s) =>
		s.sceneCount >= STAGE_THRESHOLDS.beatSheetScenes &&
		s.outlinedSceneCount >= STAGE_THRESHOLDS.beatSheetScenes,
	treatment: (s) => s.proseOutlineSceneCount >= STAGE_THRESHOLDS.treatmentProseScenes,
	'first-draft': (s) =>
		s.sceneCount > 0 &&
		s.pageCount >= STAGE_THRESHOLDS.firstDraftMinimumPages &&
		share(s.scenesWithContent, s.sceneCount) >= STAGE_THRESHOLDS.firstDraftContentShare,
	'second-draft': (s) =>
		s.draftBaseline !== null && s.sessionCount >= STAGE_THRESHOLDS.secondDraftSessions,
	rewrite: (s) => s.draftBaseline !== null && structureChanged(s),
	polish: (s) =>
		s.draftBaseline !== null &&
		s.sceneCount > 0 &&
		s.sceneCount === s.draftBaseline.sceneCount &&
		share(s.scenesWithContent, s.sceneCount) >= STAGE_THRESHOLDS.polishContentShare &&
		recentWorkIsRefinement(s),
	'production-draft': (s) =>
		s.titlePageComplete && s.sceneNumbersLocked && s.openRevisionMarks === 0,
	'shooting-draft': (s) =>
		s.titlePageComplete && s.sceneNumbersLocked && s.revisionColoursActive > 0,
	'locked-script': (s) => s.isLocked,
	completed: (s) => s.isLocked && s.isCompleted
};

/**
 * The furthest rung this screenplay's evidence supports.
 *
 * Scanned from the top down so that a screenplay satisfying several rules lands
 * on the most advanced one. Rules for later stages are strictly harder, so this
 * cannot skip a rung the writer has genuinely passed - and if it could, moving
 * forward is the correct failure.
 */
export function evidencedStage(signals: CraftSignals): ProductionStage {
	for (let index = PRODUCTION_STAGES.length - 1; index >= 0; index -= 1) {
		const stage = PRODUCTION_STAGES[index];
		if (RULES[stage](signals)) return stage;
	}
	return PRODUCTION_STAGES[0];
}

/**
 * Assess where a screenplay is.
 *
 * `confirmed` is the set of gated stages the writer has already agreed to, read
 * from the project's stage history. Passing it in rather than looking it up
 * keeps this function pure and keeps the record of consent in one place.
 */
export function assessProductionStage(
	signals: CraftSignals,
	currentStage: ProductionStage,
	confirmed: ProductionStage[] = []
): StageAssessment {
	const evidenced = evidencedStage(signals);
	const agreed = new Set(confirmed);
	let stage = furthest(currentStage, PRODUCTION_STAGES[0]);
	let awaiting: ProductionStage | null = null;
	for (let index = stageIndex(stage) + 1; index <= stageIndex(evidenced); index += 1) {
		const next = PRODUCTION_STAGES[index];
		if (requiresConfirmation(next) && !agreed.has(next)) {
			awaiting = next;
			break;
		}
		stage = next;
	}
	return { evidenced, stage, awaitingConfirmation: awaiting };
}

/**
 * Whether a stage may be offered to the writer for confirmation.
 *
 * Separate from the assessment so the dialog and the inference cannot disagree:
 * a gate is offerable exactly when the evidence has reached it and every rung
 * below it has already been passed.
 */
export function canOfferStage(
	stage: ProductionStage,
	signals: CraftSignals,
	currentStage: ProductionStage
): boolean {
	if (!requiresConfirmation(stage)) return false;
	if (isAtLeast(currentStage, stage)) return false;
	if (stageIndex(stage) !== stageIndex(currentStage) + 1) return false;
	return isAtLeast(evidencedStage(signals), stage);
}
