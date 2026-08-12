/**
 * What kind of language a passage is written in.
 *
 * This module reads the *source* and says what it finds: slang, an idiom,
 * profanity, a contraction, a marker of sarcasm. It does not translate anything
 * and it cannot fix anything. Its output has exactly two uses, and being clear
 * about them is what keeps the feature honest.
 *
 * A provider that accepts context is told what it is looking at, so it can
 * choose register rather than reaching for the dictionary sense of a word.
 *
 * A provider that does not accept context - the browser's on-device translator
 * takes a bare string and nothing else - cannot be helped. There the detection
 * becomes a review flag instead: Cadence marks the line as one a machine is
 * likely to have flattened, and says so, rather than presenting a literal
 * rendering of "Yeah, right." as a finished translation.
 *
 * The lexicons are English-source. That is a real limit, stated rather than
 * hidden: a French screenplay gets structural translation and no register
 * detection until French lexicons exist.
 */

/** What was found in a passage. Several can be true of one line. */
export type RegisterFlag =
	'slang' | 'idiom' | 'profanity' | 'contraction' | 'sarcasm' | 'interruption' | 'hesitation';

export interface RegisterReading {
	flags: readonly RegisterFlag[];
	/**
	 * How likely a context-free translation is to lose something, in [0, 1].
	 *
	 * Not a translation-quality score. It is the size of the gap between what
	 * the line says and what a dictionary would make of it.
	 */
	risk: number;
	/** The specific expressions found, for the review list and for context. */
	matches: readonly string[];
}

export const EMPTY_READING: RegisterReading = { flags: [], risk: 0, matches: [] };

/**
 * Multi-word expressions whose meaning is not the sum of their words.
 *
 * Every entry is here because a word-for-word rendering produces either
 * nonsense or a different claim. `pulling my leg` is not about a leg.
 */
const IDIOMS: readonly string[] = [
	'pulling my leg',
	'pull my leg',
	'pulling your leg',
	'break a leg',
	'piece of cake',
	'spill the beans',
	'hit the road',
	'hit the sack',
	'call it a night',
	'call it a day',
	'under the weather',
	'over the moon',
	'cold feet',
	'cost an arm and a leg',
	'bite the bullet',
	'let the cat out of the bag',
	'beat around the bush',
	'off the hook',
	'in the dark',
	'give me a break',
	'gimme a break',
	'cut it out',
	'knock it off',
	'get real',
	'no way',
	'big deal',
	'my ass',
	'like hell',
	'the hell with it',
	'stab in the back',
	'behind my back',
	'out of the blue',
	'once in a blue moon',
	'on thin ice',
	'read between the lines',
	'through the roof',
	'up in the air',
	'down the drain',
	'pain in the ass',
	'pain in the neck',
	'lose your nerve',
	'keep your shirt on',
	'take it easy',
	'watch your mouth',
	'shut your mouth',
	'wrapped around her finger',
	'wrapped around his finger'
];

/**
 * Informal vocabulary. Register, not meaning: rendering `gonna` as the formal
 * future is grammatically right and dramatically wrong, because the character
 * chose the casual form.
 */
const SLANG: readonly string[] = [
	'gonna',
	'wanna',
	'gotta',
	'gimme',
	'lemme',
	'kinda',
	'sorta',
	'outta',
	'dunno',
	'ain’t',
	"ain't",
	'yeah',
	'yep',
	'nope',
	'nah',
	'hey',
	'bro',
	'dude',
	'man',
	'buddy',
	'pal',
	'kiddo',
	'folks',
	'guys',
	'cop',
	'cops',
	'bucks',
	'grand',
	'joint',
	'booze',
	'smokes',
	'creep',
	'jerk',
	'punk',
	'sucker',
	'loser',
	'freak',
	'nuts',
	'crazy',
	'wasted',
	'busted',
	'screwed',
	'ripped off',
	'hang on',
	'hold up',
	'come on',
	'shut up',
	'get lost',
	'beat it',
	'no kidding',
	'you kidding me',
	'are you kidding',
	'what’s up',
	"what's up",
	'sup',
	'whatever',
	'chill',
	'legit',
	'sketchy',
	'shady'
];

/**
 * Profanity, graded by force.
 *
 * The grade is what matters. A translation that renders `fuck off` as a mild
 * dismissal has changed the scene, and one that renders `damn` as the strongest
 * available obscenity has changed it just as much in the other direction.
 */
const PROFANITY: ReadonlyArray<{ term: string; intensity: 1 | 2 | 3 }> = [
	{ term: 'damn', intensity: 1 },
	{ term: 'damned', intensity: 1 },
	{ term: 'hell', intensity: 1 },
	{ term: 'crap', intensity: 1 },
	{ term: 'god', intensity: 1 },
	{ term: 'jesus', intensity: 1 },
	{ term: 'christ', intensity: 1 },
	{ term: 'bloody', intensity: 1 },
	{ term: 'ass', intensity: 2 },
	{ term: 'arse', intensity: 2 },
	{ term: 'bastard', intensity: 2 },
	{ term: 'bitch', intensity: 2 },
	{ term: 'shit', intensity: 2 },
	{ term: 'bullshit', intensity: 2 },
	{ term: 'piss', intensity: 2 },
	{ term: 'prick', intensity: 2 },
	{ term: 'dick', intensity: 2 },
	{ term: 'son of a bitch', intensity: 2 },
	{ term: 'fuck', intensity: 3 },
	{ term: 'fucking', intensity: 3 },
	{ term: 'fucked', intensity: 3 },
	{ term: 'motherfucker', intensity: 3 },
	{ term: 'cunt', intensity: 3 }
];

/**
 * Phrases that are usually said meaning the opposite.
 *
 * Sarcasm cannot be detected from a sentence alone, so this is deliberately a
 * short list of set phrases that are sarcastic far more often than not, and the
 * caller is expected to weigh it against context - a `(dryly)` parenthetical,
 * or an action line that contradicts the words.
 */
const SARCASM_PHRASES: readonly string[] = [
	'yeah right',
	'yeah, right',
	'sure you are',
	'sure you did',
	'oh great',
	'oh, great',
	'oh wonderful',
	'just great',
	'that’s just great',
	"that's just great",
	'nice going',
	'good for you',
	'lucky me',
	'how nice',
	'terrific',
	'wonderful',
	'brilliant',
	'my hero',
	'tell me about it',
	'you don’t say',
	"you don't say",
	'no kidding',
	'big surprise',
	'what a shock',
	'colour me shocked',
	'color me shocked'
];

/** Parenthetical directions that mark the line above as not literal. */
const SARCASM_DIRECTIONS: readonly string[] = [
	'sarcastic',
	'sarcastically',
	'dryly',
	'dry',
	'mocking',
	'mockingly',
	'ironic',
	'ironically',
	'deadpan',
	'wry',
	'wryly',
	'bitter',
	'bitterly',
	'flat'
];

const CONTRACTION = /\b\w+['’](?:s|t|re|ve|ll|d|m)\b/i;
/**
 * An em dash or double hyphen at the end is a line being cut off.
 *
 * Written as escapes rather than literal dashes so the characters this has to
 * detect do not themselves appear in Cadence's source, which the copy-quality
 * gate forbids.
 */
const INTERRUPTION = new RegExp('(?:--|[\u2014\u2013])\s*$');
/** Ellipsis mid-line, or the stammer of a repeated opening syllable. */
const HESITATION = /(?:\.\.\.|…)|\b(\w{1,3})-\1/i;

function normalise(text: string): string {
	return text.toLowerCase().replace(/[’]/g, "'");
}

/** Whole-word/phrase containment, so `ass` does not fire inside `passage`. */
function containsPhrase(haystack: string, needle: string): boolean {
	const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]");
	return new RegExp(`(?:^|[^\\p{L}])${escaped}(?:$|[^\\p{L}])`, 'iu').test(haystack);
}

export interface ReadRegisterOptions {
	/**
	 * The parenthetical attached to this line, if any. `(sarcastic)` is the
	 * strongest sarcasm signal available and outranks the phrase list.
	 */
	direction?: string | null;
}

/**
 * Read a passage.
 *
 * Order matters only for `risk`, which is the maximum of what was found rather
 * than a sum: a line with an idiom and a contraction is not twice as hard as a
 * line with an idiom.
 */
export function readRegister(text: string, options: ReadRegisterOptions = {}): RegisterReading {
	const raw = text.trim();
	if (raw.length === 0) return EMPTY_READING;

	const hay = normalise(raw);
	const flags = new Set<RegisterFlag>();
	const matches: string[] = [];
	let risk = 0;

	for (const idiom of IDIOMS) {
		if (containsPhrase(hay, normalise(idiom))) {
			flags.add('idiom');
			matches.push(idiom);
			risk = Math.max(risk, 0.9);
		}
	}

	for (const term of SLANG) {
		if (containsPhrase(hay, normalise(term))) {
			flags.add('slang');
			matches.push(term);
			risk = Math.max(risk, 0.6);
		}
	}

	for (const { term, intensity } of PROFANITY) {
		if (containsPhrase(hay, normalise(term))) {
			flags.add('profanity');
			matches.push(term);
			// Strong profanity is the most commonly sanitised thing in machine
			// translation, so it carries the highest risk in the table.
			risk = Math.max(risk, intensity === 3 ? 0.95 : intensity === 2 ? 0.75 : 0.45);
		}
	}

	const direction = options.direction ? normalise(options.direction) : '';
	const directed = SARCASM_DIRECTIONS.some((word) => containsPhrase(direction, word));
	if (directed) {
		flags.add('sarcasm');
		risk = Math.max(risk, 0.95);
	} else {
		for (const phrase of SARCASM_PHRASES) {
			if (containsPhrase(hay, normalise(phrase))) {
				flags.add('sarcasm');
				matches.push(phrase);
				risk = Math.max(risk, 0.85);
				break;
			}
		}
	}

	if (CONTRACTION.test(raw)) {
		flags.add('contraction');
		risk = Math.max(risk, 0.2);
	}
	if (INTERRUPTION.test(raw)) {
		flags.add('interruption');
		risk = Math.max(risk, 0.3);
	}
	if (HESITATION.test(raw)) {
		flags.add('hesitation');
		risk = Math.max(risk, 0.3);
	}

	return {
		flags: [...flags],
		risk,
		matches: [...new Set(matches)]
	};
}

/** The strongest profanity in a passage, or 0. Used to check intensity survived. */
export function profanityIntensity(text: string): 0 | 1 | 2 | 3 {
	const hay = normalise(text);
	let level: 0 | 1 | 2 | 3 = 0;
	for (const { term, intensity } of PROFANITY) {
		if (containsPhrase(hay, normalise(term)) && intensity > level) level = intensity;
	}
	return level;
}

/**
 * Whether a reading is worth putting in front of the writer.
 *
 * The threshold exists so review stays useful. A screenplay is mostly
 * contractions, and a review list that includes every "don't" is a list nobody
 * reads to the end.
 */
export function needsReview(reading: RegisterReading, threshold = 0.6): boolean {
	return reading.risk >= threshold;
}
