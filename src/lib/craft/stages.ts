// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Values and logic recovered verbatim from the SSR bundle. TypeScript types were
// erased by compilation and have been re-derived from how the values are used.

/**
 * The stages a screenplay passes through on its way to being a film.
 *
 * These are the names a working writer already uses. Nothing here is invented
 * for the software, and nothing here is a level: a stage is a description of
 * what the pages currently are, not a rank the writer has climbed to. That
 * distinction is the whole feature. "Second Draft" tells a writer something
 * true about their screenplay; "Level 4" tells them something about Cadence.
 *
 * The order is load-bearing. Progress is monotonic along it - a screenplay that
 * loses forty pages has not gone back to being a treatment - and the adaptive
 * interface reads bands off it.
 */
export const PRODUCTION_STAGES = [
	'concept',
	'premise',
	'outline',
	'beat-sheet',
	'treatment',
	'first-draft',
	'second-draft',
	'rewrite',
	'polish',
	'production-draft',
	'shooting-draft',
	'locked-script',
	'completed'
] as const;

export type ProductionStage = (typeof PRODUCTION_STAGES)[number];

/** The four bands the adaptive interface reads off the ladder. */
export type StageBand = 'planning' | 'drafting' | 'revising' | 'final';

export const FIRST_STAGE: ProductionStage = 'concept';

// RECOVERY GAP: the bundle contains a bare `new Set(PRODUCTION_STAGES)` whose
// assignment was tree-shaken away, so the name of the exported set and of the
// type guard that used it are not recoverable. Nothing is invented in its place.

/** Position on the ladder. Every ordering question goes through this. */
export function stageIndex(stage: ProductionStage): number {
	return PRODUCTION_STAGES.indexOf(stage);
}

export function isAtLeast(stage: ProductionStage, floor: ProductionStage): boolean {
	return stageIndex(stage) >= stageIndex(floor);
}

/** The later of two stages. Progress never runs backwards. */
export function furthest(a: ProductionStage, b: ProductionStage): ProductionStage {
	return stageIndex(a) >= stageIndex(b) ? a : b;
}

export const STAGE_LABELS: Record<ProductionStage, string> = {
	concept: 'Concept',
	premise: 'Premise',
	outline: 'Outline',
	'beat-sheet': 'Beat Sheet',
	treatment: 'Treatment',
	'first-draft': 'First Draft',
	'second-draft': 'Second Draft',
	rewrite: 'Rewrite',
	polish: 'Polish',
	'production-draft': 'Production Draft',
	'shooting-draft': 'Shooting Draft',
	'locked-script': 'Locked Script',
	completed: 'Completed'
};

/**
 * What each stage means, in the writer's terms.
 *
 * Shown when a past step on the dashboard timeline is opened. Factual, and
 * about the screenplay rather than about the writer.
 */
export const STAGE_DESCRIPTIONS: Record<ProductionStage, string> = {
	concept: 'An idea with a place to put it.',
	premise: 'The story has a title and a line that describes it.',
	outline: 'Scenes exist in order.',
	'beat-sheet': 'The shape is broken down into beats.',
	treatment: 'The story is written out in prose.',
	'first-draft': 'The screenplay exists end to end.',
	'second-draft': 'The draft has been returned to and reworked.',
	rewrite: 'The structure itself has changed.',
	polish: 'The shape is settled; the work is in the lines.',
	'production-draft': 'Formatted and numbered for the people who will make it.',
	'shooting-draft': 'Issued to the floor, with revisions tracked by colour.',
	'locked-script': 'Pages are locked. Changes are revisions.',
	completed: 'Finished.'
};

const CONFIRMATION_SET = new Set<ProductionStage>([
	'production-draft',
	'shooting-draft',
	'locked-script',
	'completed'
]);

export function requiresConfirmation(stage: ProductionStage): boolean {
	return CONFIRMATION_SET.has(stage);
}

export function stageBand(stage: ProductionStage): StageBand {
	switch (stage) {
		case 'concept':
		case 'premise':
		case 'outline':
		case 'beat-sheet':
			return 'planning';
		case 'treatment':
		case 'first-draft':
		case 'second-draft':
			return 'drafting';
		case 'rewrite':
		case 'polish':
		case 'production-draft':
			return 'revising';
		default:
			return 'final';
	}
}
