// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

/**
 * How the interface changes as the screenplay does.
 *
 * The intent is subconscious. A writer should not be able to point at what
 * changed between their outline and their shooting draft; they should only
 * notice that planning felt roomier and that the final pass felt sharper. So
 * every value here moves within a range small enough to be felt and too small to
 * be read, and there are four steps rather than thirteen - a change per stage
 * would be a change a writer could catch, and catching it makes it a gimmick.
 *
 * Nothing here touches colour meaning, contrast or control metrics. Padding,
 * border strength and the weight of secondary text are the only things allowed
 * to move, because they are the only things whose drift cannot make text harder
 * to read or a button harder to hit.
 */

import { stageBand, type ProductionStage, type StageBand } from './stages';

export interface StageTheme {
	padding: string;
	borderStrength: string;
	secondaryStrength: string;
	accentStrength: string;
	headingTracking: string;
}

/**
 * The four bands.
 *
 * planning  - room to think. The loosest spacing and the softest edges.
 * drafting  - the standard Cadence design, unmodified. This is the baseline
 *             every other band is described as a deviation from, which is what
 *             keeps the deviations honest.
 * revising  - less to look at. Borders and secondary text step back so the
 *             remaining attention lands on the lines being changed.
 * final     - precision. Tightest tracking, most confident accent, nothing soft.
 */
const THEMES: Record<StageBand, StageTheme> = {
	planning: {
		padding: '1.12',
		borderStrength: '0.75',
		secondaryStrength: '0.92',
		accentStrength: '0.85',
		headingTracking: '-0.01em'
	},
	drafting: {
		padding: '1',
		borderStrength: '1',
		secondaryStrength: '1',
		accentStrength: '1',
		headingTracking: '-0.02em'
	},
	revising: {
		padding: '1',
		borderStrength: '0.72',
		secondaryStrength: '0.8',
		accentStrength: '0.9',
		headingTracking: '-0.03em'
	},
	final: {
		padding: '0.96',
		borderStrength: '0.9',
		secondaryStrength: '0.86',
		accentStrength: '1.15',
		headingTracking: '-0.04em'
	}
};

export function stageTheme(stage: ProductionStage): StageTheme {
	return THEMES[stageBand(stage)];
}

/**
 * The theme as an inline `style` string for a project wrapper.
 *
 * Custom properties rather than classes, so the adaptation cascades into every
 * component inside the project without any of them importing anything, and so a
 * component that does not opt in is simply unaffected.
 */
export function stageThemeStyle(stage: ProductionStage): string {
	const theme = stageTheme(stage);
	return [
		`--stage-padding-scale:${theme.padding}`,
		`--stage-border-strength:${theme.borderStrength}`,
		`--stage-secondary-strength:${theme.secondaryStrength}`,
		`--stage-accent-strength:${theme.accentStrength}`,
		`--stage-heading-tracking:${theme.headingTracking}`
	].join(';');
}
