// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Schemas and values recovered verbatim from the SSR bundle. The interfaces and
// unions below were erased by compilation and are re-derived from how the craft
// layer consumes them.

/**
 * The vocabulary the craft system is written in.
 *
 * Nothing in this file imports a store, a component or a browser API, so the
 * layers below - inference, milestone detection, insights - stay usable from a
 * test, a worker or a server job.
 */

import { z } from 'zod';
import { PRODUCTION_STAGES, type ProductionStage } from './stages';

const isoDatetime = z.iso.datetime();

/** How loudly a milestone is allowed to announce itself. */
export type MilestoneClass = 'silent' | 'quiet' | 'major';

/**
 * Where a reading came from.
 *
 * Only `writing` and `confirmation` are earned by the writer. `migration` seeds
 * a project that has never been assessed and `restore` reopens one, and neither
 * may put anything on screen.
 */
export type CraftSource = 'writing' | 'confirmation' | 'migration' | 'restore';

export const craftLogEntrySchema = z.object({
	milestoneKey: z.string().min(1),
	milestoneClass: z.enum(['silent', 'quiet', 'major']),
	occurredAt: isoDatetime
});

export type CraftLogEntry = z.infer<typeof craftLogEntrySchema>;

export const stageHistoryEntrySchema = z.object({
	stage: z.enum(PRODUCTION_STAGES),
	reachedAt: isoDatetime,
	/** True when the writer agreed to it rather than Cadence inferring it. */
	confirmed: z.boolean().default(false)
});

export type StageHistoryEntry = z.infer<typeof stageHistoryEntrySchema>;

export const draftBaselineSchema = z.object({
	sceneCount: z.number().int().nonnegative(),
	pageCount: z.number().int().nonnegative(),
	dialogueRatio: z.number().min(0).max(1),
	capturedAt: isoDatetime
});

export type DraftBaseline = z.infer<typeof draftBaselineSchema>;

/**
 * The part of a writing session the craft layer reads.
 *
 * Structural rather than an import of the stored session type, so the rules stay
 * independent of the database schema.
 */
export interface CraftSessionSummary {
	wordsAdded: number;
	wordsRemoved: number;
}

/** Everything inference is allowed to know about a screenplay. */
export interface CraftSignals {
	hasTitle: boolean;
	hasLogline: boolean;
	sceneCount: number;
	outlinedSceneCount: number;
	proseOutlineSceneCount: number;
	scenesWithContent: number;
	pageCount: number;
	dialogueRatio: number;
	actionRatio: number;
	titlePageComplete: boolean;
	sceneNumbersLocked: boolean;
	revisionColoursActive: number;
	openRevisionMarks: number;
	sessionCount: number;
	isLocked: boolean;
	isCompleted: boolean;
	draftBaseline: DraftBaseline | null;
	recentSessions: CraftSessionSummary[];
}

/** A milestone that has just become true. */
export interface Milestone {
	key: string;
	milestoneClass: MilestoneClass;
	title: string;
	occurredAt: string;
	source: CraftSource;
	/** Present only on milestones that are the arrival of a stage. */
	stage?: ProductionStage;
}

/** A reading of a project that has nothing in it yet. */
export const EMPTY_CRAFT_SIGNALS: CraftSignals = {
	hasTitle: false,
	hasLogline: false,
	sceneCount: 0,
	outlinedSceneCount: 0,
	proseOutlineSceneCount: 0,
	scenesWithContent: 0,
	pageCount: 0,
	dialogueRatio: 0,
	actionRatio: 0,
	titlePageComplete: false,
	sceneNumbersLocked: false,
	revisionColoursActive: 0,
	openRevisionMarks: 0,
	sessionCount: 0,
	isLocked: false,
	isCompleted: false,
	draftBaseline: null,
	recentSessions: []
};

/** Only work done in the editor may interrupt the writer. */
export function isWriterEarned(source: CraftSource): boolean {
	return source === 'writing' || source === 'confirmation';
}
