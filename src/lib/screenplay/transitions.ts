import { TRANSITIONS, type Transition } from './constants';

/**
 * Suggest transition tokens that match what the writer has typed. Matching is
 * case-insensitive and ignores trailing punctuation so "cut" surfaces
 * "CUT TO:" and "SMASH CUT TO:".
 */
export function suggestTransitions(input: string): Transition[] {
	const needle = input
		.trim()
		.toUpperCase()
		.replace(/[.:]+$/, '');
	if (needle.length === 0) return [...TRANSITIONS];
	return TRANSITIONS.filter((transition) => {
		const bare = transition.replace(/[.:]+$/, '');
		return bare.startsWith(needle) || bare.includes(` ${needle}`);
	});
}

/** True when the text (ignoring case/whitespace) is a known transition token. */
export function isTransition(text: string): boolean {
	const value = text.trim().toUpperCase();
	return TRANSITIONS.some((transition) => transition === value);
}

/** Normalise loosely typed transition text to its canonical token when possible. */
export function normaliseTransition(text: string): string {
	const needle = text
		.trim()
		.toUpperCase()
		.replace(/[.:]+$/, '');
	const match = TRANSITIONS.find((transition) => transition.replace(/[.:]+$/, '') === needle);
	return match ?? text.trim().toUpperCase();
}
