// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// The class body and its comments are recovered verbatim. Two things could not
// survive compilation and are restored deliberately:
//
//   - the `$state` and `$derived` rune wrappers. SSR compilation strips `$state`
//     to a plain field and lowers `$derived` to an internal `derived()` call, so
//     the reactive fields are re-declared from the compiled shape. The file is
//     named `.svelte.ts`, which exists precisely so runes may be used here.
//   - the `$state.snapshot` call, which the recovered comment below names outright.

import { isoFromMs, nowMs } from '$lib/util/time';
import { assessProductionStage, canOfferStage } from './production-stage';
import { bySignificance, checkMilestones, presentable, toLogEntry } from './signals';
import { FIRST_STAGE, PRODUCTION_STAGES, stageIndex, type ProductionStage } from './stages';
import {
	EMPTY_CRAFT_SIGNALS,
	type CraftLogEntry,
	type CraftSignals,
	type CraftSource,
	type DraftBaseline,
	type Milestone,
	type StageHistoryEntry
} from './types';

/** The fields a craft advance writes back to the project row. */
export interface CraftStatePatch {
	productionStage: ProductionStage;
	stageHistory: StageHistoryEntry[];
	craftLog: CraftLogEntry[];
	draftBaseline: DraftBaseline | null;
	isLocked: boolean;
	isCompleted: boolean;
}

export interface OpenCraftInput {
	projectId: string;
	stage: ProductionStage;
	stageHistory: StageHistoryEntry[];
	craftLog: CraftLogEntry[];
	signals: CraftSignals;
}

export interface CraftStateOptions {
	persist?: (projectId: string, patch: CraftStatePatch) => void;
	now?: () => number;
}

/** A milestone may not be shown twice inside ten minutes. */
const REPEAT_SUPPRESSION_MS = 6e5;

export class CraftState {
	projectId = $state<string | null>(null);
	stage = $state<ProductionStage>(FIRST_STAGE);
	stageHistory = $state<StageHistoryEntry[]>([]);
	craftLog = $state<CraftLogEntry[]>([]);
	signals = $state<CraftSignals>(EMPTY_CRAFT_SIGNALS);
	/** The toast currently on screen. One at a time, always. */
	activeQuietMilestone = $state<Milestone | null>(null);
	/** The overlay currently holding the screen. */
	activeMajorMilestone = $state<Milestone | null>(null);
	/** A gated stage the evidence supports and the writer has not answered. */
	pendingConfirmation = $state<ProductionStage | null>(null);
	showMajorOverlay = $derived(this.activeMajorMilestone !== null);

	quietQueue: Milestone[] = [];
	lastShownAt: Record<string, number> = {};
	persist: ((projectId: string, patch: CraftStatePatch) => void) | undefined;
	now: () => number;

	constructor(options: CraftStateOptions = {}) {
		this.persist = options.persist;
		this.now = options.now ?? nowMs;
	}

	/** Stages the writer has explicitly agreed to, from the history. */
	get confirmedStages(): ProductionStage[] {
		return this.stageHistory.filter((entry) => entry.confirmed).map((entry) => entry.stage);
	}

	/** When each stage was reached, for the dashboard timeline. */
	reachedAt(stage: ProductionStage): string | null {
		return this.stageHistory.find((entry) => entry.stage === stage)?.reachedAt ?? null;
	}

	/**
	 * Open a project.
	 *
	 * The first assessment of a project that has never been assessed is a seed:
	 * its stage is set and every milestone it already satisfies is written to the
	 * log without any of them reaching the screen. That is what stops an existing
	 * ninety-page screenplay from announcing four milestones the first time it is
	 * opened after this feature ships - and because the log is persisted, opening
	 * it again tomorrow is silent too.
	 */
	open(input: OpenCraftInput): void {
		this.projectId = input.projectId;
		this.stage = input.stage;
		this.stageHistory = [...input.stageHistory];
		this.craftLog = [...input.craftLog];
		this.signals = input.signals;
		this.activeQuietMilestone = null;
		this.activeMajorMilestone = null;
		this.pendingConfirmation = null;
		this.quietQueue = [];
		this.lastShownAt = {};
		this.advance(input.signals, this.craftLog.length === 0 ? 'migration' : 'restore');
	}

	/**
	 * Feed a new reading through the pipeline.
	 *
	 * The only entry point that advances anything. Callers say where the reading
	 * came from and nothing else; whether a stage moved, whether a milestone
	 * happened and whether the writer should see it are decided here, by the pure
	 * modules, in that order.
	 */
	apply(signals: CraftSignals, source: CraftSource = 'writing'): void {
		if (!this.projectId) return;
		this.signals = signals;
		this.advance(signals, source);
	}

	/**
	 * The writer agreed to a gated stage.
	 *
	 * Recorded as confirmed in the history, which is what `assessProductionStage`
	 * reads to know the door is open. Consent is stored once and never asked for
	 * again.
	 */
	confirmStage(stage: ProductionStage): void {
		if (!this.projectId || this.pendingConfirmation !== stage) return;
		const at = isoFromMs(this.now());
		this.stageHistory = [...this.stageHistory, { stage, reachedAt: at, confirmed: true }];
		this.pendingConfirmation = null;
		if (stage === 'locked-script') this.setLocked(true, false);
		if (stage === 'completed') this.setCompleted(true, false);
		this.advance(
			{
				...this.signals,
				isLocked: this.signals.isLocked || stageIndex(stage) >= stageIndex('locked-script'),
				isCompleted: this.signals.isCompleted || stage === 'completed'
			},
			'confirmation'
		);
	}

	/**
	 * "Not yet."
	 *
	 * Dismisses the offer without recording anything. The evidence has not
	 * changed, so the offer returns the next time the project is opened - but it
	 * does not return during this session, which is the difference between an
	 * invitation and nagging.
	 */
	declineStage(): void {
		this.pendingConfirmation = null;
	}

	setLocked(isLocked: boolean, save = true): void {
		this.signals = { ...this.signals, isLocked };
		if (save) this.save();
	}

	setCompleted(isCompleted: boolean, save = true): void {
		this.signals = { ...this.signals, isCompleted };
		if (save) this.save();
	}

	/** The toast finished its three seconds, or the writer left the page. */
	dismissQuiet(key?: string): void {
		if (!this.activeQuietMilestone) return;
		if (key !== undefined && this.activeQuietMilestone.key !== key) return;
		this.activeQuietMilestone = null;
		this.pumpQuietQueue();
	}

	/** The overlay finished, or was dismissed. */
	dismissMajor(key?: string): void {
		if (!this.activeMajorMilestone) return;
		if (key !== undefined && this.activeMajorMilestone.key !== key) return;
		this.activeMajorMilestone = null;
		this.pumpQuietQueue();
	}

	/** Leave the project. Nothing survives the screen it belonged to. */
	close(): void {
		this.projectId = null;
		this.stage = FIRST_STAGE;
		this.stageHistory = [];
		this.craftLog = [];
		this.signals = EMPTY_CRAFT_SIGNALS;
		this.activeQuietMilestone = null;
		this.activeMajorMilestone = null;
		this.pendingConfirmation = null;
		this.quietQueue = [];
		this.lastShownAt = {};
	}

	/**
	 * Move the ladder, record what that earned, and route anything worth showing.
	 *
	 * The order matters and is the whole of the method: assess, then detect, then
	 * present. Detection is given the stages newly arrived at so that a stage
	 * milestone and the stage itself can never disagree about whether something
	 * happened.
	 */
	advance(signals: CraftSignals, source: CraftSource): void {
		const at = isoFromMs(this.now());
		const assessment = assessProductionStage(signals, this.stage, this.confirmedStages);
		const reached: ProductionStage[] = [];
		if (stageIndex(assessment.stage) > stageIndex(this.stage)) {
			const known = this.stageHistory.map((entry) => entry.stage);
			for (
				let index = stageIndex(this.stage) + 1;
				index <= stageIndex(assessment.stage);
				index += 1
			) {
				const stage = PRODUCTION_STAGES[index];
				reached.push(stage);
				if (!known.includes(stage)) {
					this.stageHistory = [...this.stageHistory, { stage, reachedAt: at, confirmed: false }];
				}
			}
			this.stage = assessment.stage;
		}
		this.pendingConfirmation =
			assessment.awaitingConfirmation &&
			canOfferStage(assessment.awaitingConfirmation, signals, this.stage)
				? assessment.awaitingConfirmation
				: null;
		const found = checkMilestones({
			signals,
			craftLog: this.craftLog,
			stagesReached: reached,
			source,
			now: at
		});
		if (found.length > 0) {
			this.craftLog = [...this.craftLog, ...found.map(toLogEntry)];
			for (const milestone of presentable(found).sort(bySignificance)) this.enqueue(milestone);
		}
		if (reached.length > 0 || found.length > 0) this.save();
	}

	/**
	 * Put a milestone on screen, or in the line for it.
	 *
	 * A major takes the screen immediately and pushes any toast aside: the two
	 * are never up together, because an overlay that dims the editor to forty per
	 * cent with a notification floating over it is two designs arguing.
	 */
	enqueue(milestone: Milestone): void {
		const lastShown = this.lastShownAt[milestone.key];
		const at = this.now();
		if (lastShown !== undefined && at - lastShown < REPEAT_SUPPRESSION_MS) return;
		this.lastShownAt[milestone.key] = at;
		if (milestone.milestoneClass === 'major') {
			this.activeQuietMilestone = null;
			this.activeMajorMilestone = milestone;
			return;
		}
		if (this.activeQuietMilestone || this.activeMajorMilestone) {
			this.quietQueue.push(milestone);
			return;
		}
		this.activeQuietMilestone = milestone;
	}

	pumpQuietQueue(): void {
		if (this.activeQuietMilestone || this.activeMajorMilestone) return;
		this.activeQuietMilestone = this.quietQueue.shift() ?? null;
	}

	/**
	 * The state as plain, cloneable data.
	 *
	 * `$state.snapshot` is load-bearing, not tidiness. Rune state is a Proxy, and
	 * IndexedDB stores values with the structured clone algorithm, which refuses a
	 * Proxy outright: persisting `this.craftLog` directly throws `DataCloneError`
	 * and loses the write. Spreading the array is not enough either - the entries
	 * inside it are proxies too - so the unwrap has to be deep and has to happen
	 * here, once, rather than at each of the two call sites that persist.
	 */
	snapshotPatch(): CraftStatePatch {
		return {
			productionStage: this.stage,
			stageHistory: $state.snapshot(this.stageHistory),
			craftLog: $state.snapshot(this.craftLog),
			draftBaseline: $state.snapshot(this.signals.draftBaseline),
			isLocked: this.signals.isLocked,
			isCompleted: this.signals.isCompleted
		};
	}

	save(): void {
		const projectId = this.projectId;
		if (!projectId || !this.persist) return;
		this.persist(projectId, this.snapshotPatch());
	}
}

// RECOVERY GAP, deliberate. The bundle also carries the module level singleton:
//
//   export const craft = new CraftState({
//       persist: async (projectId, patch) => {
//           try {
//               const { projectsRepo } = await import('$lib/db');
//               await projectsRepo.saveCraftState(projectId, patch);
//           } catch (error) {
//               const { logInternalError } = await import('$lib/util/logging');
//               logInternalError('craft-state-save', error);
//           }
//       }
//   });
//
// It is held back rather than reconstructed because `projectsRepo.saveCraftState`
// and the project fields it writes belong to the persistence generation that this
// working tree predates. Landing it requires Dexie schema version 6, the nine
// field backfill, and the four repository methods described in the recovery
// report. Writing it now would either fail to compile or force those changes in
// silently, and integration is a separate, deliberate step.
//
// `CraftState` takes `persist` as a constructor option, so nothing about the
// class needs to change when the singleton is restored.
