// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.

/**
 * Guessing what kind of film this is, from what it talks about.
 *
 * Genre matters to runtime because it moves how fast people speak and how much
 * of the screen time is spent on things happening rather than on things said.
 * A comedy trades lines quickly; a horror film holds on an empty corridor.
 *
 * The guess is made from vocabulary and from the shape of the script, and it is
 * deliberately a nudge: the genre profiles in the config are all within about
 * ten percent of one, so being wrong about the genre costs a little accuracy
 * rather than producing a different answer.
 */

import { GENRES, type Genre } from './config';

export interface GenreGuess {
	genre: Genre;
	confidence: number;
	scores: Record<Genre, number>;
}

/** Words that point at a genre, and how strongly. */
const GENRE_MARKERS: Record<Genre, [RegExp, number][]> = {
	drama: [[/\b(?:father|mother|son|daughter|family|funeral|marriage|divorce|hospital)\b/giu, 1]],
	thriller: [
		[/\b(?:threat|hostage|bomb|countdown|surveillance|betray|escape|hunt)\b/giu, 1.4],
		[/\b(?:gun|knife|blood)\b/giu, 0.5]
	],
	comedy: [
		[/\b(?:laugh|joke|ridiculous|awkward|embarrass|hilarious|prank|drunk)\b/giu, 1.5],
		[/\b(?:deadpan|slapstick|punchline|sight gag)\b/giu, 0.4]
	],
	action: [
		[/\b(?:explosion|explodes|chase|helicopter|missile|gunfire|punches|kicks|crash)\b/giu, 1.5],
		[/\b(?:fires|reloads|sprints|dives|slams)\b/giu, 0.8]
	],
	crime: [
		[/\b(?:police|detective|precinct|evidence|witness|arrest|heist|robbery|murder)\b/giu, 1.5],
		[/\b(?:cop|badge|interrogat)\b/giu, 0.8]
	],
	'sci-fi': [
		[/\b(?:spaceship|starship|airlock|android|cryo|orbit|planet|alien|reactor|hologram)\b/giu, 1.8],
		[/\b(?:computer|console|module|transmission)\b/giu, 0.5]
	],
	fantasy: [
		[/\b(?:sword|sorcerer|magic|dragon|kingdom|prophec|wizard|elf|throne)\b/giu, 1.8],
		[/\b(?:castle|forest|quest)\b/giu, 0.5]
	],
	animation: [[/\b(?:cartoon|talking animal|anthropomorph|squash and stretch)\b/giu, 2]],
	romance: [
		[/\b(?:kiss|kisses|love|lovers|romance|wedding|date|heartbreak)\b/giu, 1.5],
		[/\b(?:smiles|blushes|holds her hand|holds his hand)\b/giu, 0.4]
	],
	horror: [
		[/\b(?:scream|screams|creature|blood|corpse|possessed|haunt|demon|ritual)\b/giu, 1.6],
		[/\b(?:darkness|shadow|silence|flashlight)\b/giu, 0.5]
	],
	mystery: [
		[/\b(?:clue|clues|suspect|alibi|secret|missing|investigat|truth)\b/giu, 1.4],
		[/\b(?:file|photograph|records)\b/giu, 0.4]
	]
};

/**
 * Infer a genre from the script's text.
 *
 * Scores are counted per thousand words so a feature and a short are judged the
 * same way, and drama is the default because it is the genre with the fewest
 * distinguishing words: a script that sounds like nothing in particular is
 * usually a drama.
 */
export function inferGenre(text: string, totalWords: number): GenreGuess {
	const perThousand = Math.max(1, totalWords) / 1e3;
	const scores = {} as Record<Genre, number>;
	for (const genre of GENRES) {
		let score = 0;
		for (const [pattern, weight] of GENRE_MARKERS[genre]) {
			score += ((text.match(pattern) ?? []).length * weight) / perThousand;
		}
		scores[genre] = score;
	}
	const ranked = [...GENRES].sort((a, b) => scores[b] - scores[a]);
	const best = ranked[0];
	const runnerUp = ranked[1];
	if (scores[best] < 0.6) return { genre: 'drama', confidence: 0.2, scores };
	const margin = (scores[best] - scores[runnerUp]) / Math.max(scores[best], 0.001);
	return { genre: best, confidence: Math.min(1, 0.35 + margin * 0.65), scores };
}
