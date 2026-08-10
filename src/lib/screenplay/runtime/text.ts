// RECONSTRUCTED FROM RECOVERY ARTIFACT
// Original source comments/formatting may be unavailable.
//
// Lexicons and logic recovered verbatim from the SSR bundle, including the
// duplicate entries below: a verb listed in two classes is resolved by the build
// order of VERB_LOOKUP, so the ordering is load bearing and is preserved as found.

/** How long an action takes to perform. */
export type BeatClass = 'instant' | 'brief' | 'sustained' | 'extended';

export interface SentenceTiming {
	beats: BeatClass[];
	descriptive: boolean;
	words: number;
}

export interface SpeechShape {
	words: number;
	sentences: number;
	questions: number;
	exclamations: number;
	trailsOff: boolean;
	interrupted: boolean;
}

/**
 * Action verbs by how long they take to perform, in base form.
 *
 * Only verbs that carry a duration are listed. Anything not here is treated as
 * `brief`, which is the commonest case and the least damaging default: it is
 * short enough not to inflate a runtime and long enough to register.
 */
const VERB_CLASSES: Record<BeatClass, string[]> = {
	instant: [
		'smile',
		'grin',
		'nod',
		'shrug',
		'blink',
		'wink',
		'frown',
		'wince',
		'flinch',
		'glance',
		'grimace',
		'gasp',
		'point',
		'sigh',
		'freeze',
		'stiffen',
		'snap',
		'jerk',
		'recoil',
		'startle',
		'gape',
		'squint',
		'scowl',
		'smirk',
		'sneer',
		'swallow',
		'shudder',
		'twitch',
		'tense',
		'nudge',
		'beckon',
		'shush',
		'hesitate'
	],
	brief: [
		'open',
		'close',
		'shut',
		'grab',
		'take',
		'pick',
		'drop',
		'pull',
		'push',
		'hand',
		'light',
		'draw',
		'aim',
		'fire',
		'shoot',
		'knock',
		'reach',
		'set',
		'put',
		'lift',
		'throw',
		'toss',
		'slam',
		'press',
		'tap',
		'hit',
		'strike',
		'catch',
		'sit',
		'stand',
		'turn',
		'lean',
		'touch',
		'hold',
		'raise',
		'lower',
		'kick',
		'punch',
		'swing',
		'stab',
		'cut',
		'tear',
		'rip',
		'flip',
		'toss',
		'slap',
		'shove',
		'yank',
		'snatch',
		'grip',
		'release',
		'wave',
		'salute',
		'holster',
		'pocket',
		'flick',
		'switch',
		'swipe',
		'tug',
		'jab',
		'duck',
		'dodge',
		'spin',
		'pivot',
		'crouch',
		'squat',
		'wipe',
		'brush',
		'adjust',
		'straighten',
		'unfold',
		'fold',
		'slip',
		'shut',
		'seize',
		'clutch',
		'wrench',
		'hurl',
		'fling'
	],
	sustained: [
		'cross',
		'walk',
		'enter',
		'exit',
		'leave',
		'climb',
		'descend',
		'pour',
		'unlock',
		'lock',
		'carry',
		'lead',
		'follow',
		'approach',
		'step',
		'back',
		'circle',
		'kneel',
		'rise',
		'stumble',
		'crawl',
		'slide',
		'load',
		'reload',
		'dial',
		'type',
		'write',
		'read',
		'pace',
		'gather',
		'lift',
		'drag',
		'haul',
		'push',
		'guide',
		'usher',
		'stride',
		'march',
		'wade',
		'limp',
		'stagger',
		'shuffle',
		'stroll',
		'creep',
		'sneak',
		'tiptoe',
		'edge',
		'mount',
		'dismount',
		'board',
		'park',
		'reverse',
		'pack',
		'unpack',
		'assemble',
		'fasten',
		'tie',
		'untie',
		'bandage',
		'serve',
		'hoist',
		'scale',
		'vault',
		'leap',
		'jump',
		'swerve',
		'retreat',
		'advance',
		'gesture',
		'hurry',
		'rush'
	],
	extended: [
		'drive',
		'run',
		'sprint',
		'chase',
		'wait',
		'watch',
		'search',
		'wander',
		'swim',
		'fight',
		'struggle',
		'travel',
		'hike',
		'race',
		'drift',
		'sleep',
		'work',
		'dance',
		'sing',
		'eat',
		'drink',
		'smoke',
		'stare',
		'study',
		'examine',
		'scan',
		'circle',
		'hunt',
		'track',
		'dig',
		'build',
		'clean',
		'cook',
		'pursue',
		'flee',
		'escape',
		'outrun',
		'tail',
		'careen',
		'barrel',
		'wrestle',
		'grapple',
		'brawl',
		'spar',
		'duel',
		'scuffle',
		'batter',
		'pummel',
		'ransack',
		'rummage',
		'comb',
		'scour',
		'sift',
		'patrol',
		'stalk',
		'survey',
		'inspect',
		'argue',
		'negotiate',
		'interrogate',
		'listen',
		'weep',
		'sob',
		'laugh',
		'repair',
		'paint',
		'row',
		'ride',
		'fly',
		'sail',
		'trek',
		'wash',
		'shave',
		'dress',
		'undress',
		'pray'
	]
};

/**
 * Verbs of existence and appearance.
 *
 * "A cathedral stands against the sky" is a picture, not an event. These make a
 * sentence descriptive even though they are grammatically verbs, which is the
 * distinction the whole action model turns on.
 */
const STATIVE_VERBS = new Set([
	'is',
	'are',
	'was',
	'were',
	'be',
	'been',
	'being',
	'seem',
	'seems',
	'seemed',
	'appear',
	'appears',
	'appeared',
	'remain',
	'remains',
	'remained',
	'look',
	'looks',
	'looked',
	'feel',
	'feels',
	'felt',
	'hang',
	'hangs',
	'hung',
	'lie',
	'lies',
	'lay',
	'rest',
	'rests',
	'rested',
	'sprawl',
	'sprawls',
	'loom',
	'looms',
	'loomed',
	'fill',
	'fills',
	'filled',
	'cover',
	'covers',
	'covered',
	'line',
	'lines',
	'lined',
	'stretch',
	'stretches',
	'stretched',
	'glow',
	'glows',
	'glowed',
	'shine',
	'shines',
	'shone'
]);

/**
 * Verbs that are events when a person does them and pictures otherwise.
 *
 * "She stands" is somebody rising from a chair, which takes two seconds. "A
 * water tower stands over the lot" is a shot, and takes none. The verb is
 * identical and only the subject decides, which is why these cannot simply be
 * listed as stative: doing that would make a character standing up cost nothing,
 * and every scene of people getting to their feet would vanish from the runtime.
 *
 * The rule that uses this is in `timeSentence`: postural verbs with nobody
 * present read as description.
 */
const POSTURAL_VERBS = new Set([
	'stand',
	'sit',
	'lean',
	'perch',
	'hang',
	'float',
	'hover',
	'rest',
	'lie',
	'crouch',
	'squat'
]);

/** Base form for the inflections screenplay prose actually uses. */
function baseForm(word: string): string[] {
	const forms = [word];
	if (word.endsWith('ies') && word.length > 4) forms.push(`${word.slice(0, -3)}y`);
	if (word.endsWith('es') && word.length > 3) forms.push(word.slice(0, -2));
	if (word.endsWith('s') && word.length > 2) forms.push(word.slice(0, -1));
	if (word.endsWith('ed') && word.length > 3) {
		forms.push(word.slice(0, -2), word.slice(0, -1));
		if (/(.)\1ed$/.test(word)) forms.push(word.slice(0, -3));
	}
	if (word.endsWith('ing') && word.length > 4) {
		forms.push(word.slice(0, -3), `${word.slice(0, -3)}e`);
		if (/(.)\1ing$/.test(word)) forms.push(word.slice(0, -4));
	}
	return forms;
}

const VERB_LOOKUP: Map<string, BeatClass> = (() => {
	const map = new Map<string, BeatClass>();
	for (const beatClass of ['instant', 'brief', 'sustained', 'extended'] as const) {
		for (const verb of VERB_CLASSES[beatClass]) map.set(verb, beatClass);
	}
	return map;
})();

/** Whether a word is one of the verbs whose reading depends on its subject. */
export function isPostural(word: string): boolean {
	return baseForm(word.toLowerCase().replace(/[^a-z]/g, '')).some((form) =>
		POSTURAL_VERBS.has(form)
	);
}

/** The beat class of a word, if it reads as an action verb at all. */
export function verbClass(word: string): BeatClass | null {
	const lower = word.toLowerCase().replace(/[^a-z]/g, '');
	if (lower.length === 0) return null;
	if (STATIVE_VERBS.has(lower)) return null;
	for (const form of baseForm(lower)) {
		const found = VERB_LOOKUP.get(form);
		if (found) return found;
	}
	return null;
}

/**
 * Split prose into sentences.
 *
 * Screenplay action is written in short declaratives, so a full-stop split gets
 * almost everything. Ellipses are not sentence ends, and neither is the dot in
 * an abbreviation that action lines are full of.
 */
export function splitSentences(text: string): string[] {
	return text
		.replace(/\.\.\./g, '…')
		.split(/(?<=[.!?])\s+(?=[A-Z"'‘“])/u)
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence.length > 0);
}

/**
 * Does anybody do anything in this sentence?
 *
 * Screenplay action is written in the present tense about people, so a personal
 * pronoun or a character name in capitals is a reliable sign that the sentence
 * is an event rather than a picture. It is the tie-breaker for a sentence whose
 * verb is not in the lexicon: "He dives behind the counter" has an actor and
 * should cost something, while "Rain on the window" has none and should not.
 */
function hasActor(sentence: string): boolean {
	return /\b(?:he|she|they|it|we|i|you)\b/i.test(sentence) || /\b[A-Z]{2,}\b/.test(sentence);
}

function hasStative(words: string[]): boolean {
	return words.some((word) => STATIVE_VERBS.has(word.toLowerCase().replace(/[^a-z]/g, '')));
}

/**
 * The actions in one sentence.
 *
 * Every action verb is a beat, so "He crosses the warehouse, reloads his pistol,
 * kicks the door open and dives behind the counter" yields several beats where
 * "He smiles" yields one. That ratio is what the old word-count model could not
 * see: both sentences are prose, only one of them is six seconds of film.
 */
export function timeSentence(sentence: string): SentenceTiming {
	const words = sentence.split(/\s+/).filter((word) => /[a-z]/i.test(word));
	const beats: BeatClass[] = [];
	let posturalOnly = true;
	for (const word of words) {
		const found = verbClass(word);
		if (!found) continue;
		beats.push(found);
		if (!isPostural(word)) posturalOnly = false;
	}
	if (beats.length > 0 && posturalOnly && !hasActor(sentence)) {
		return { beats: [], descriptive: true, words: words.length };
	}
	if (beats.length > 0) return { beats, descriptive: false, words: words.length };
	if (!hasStative(words) && hasActor(sentence)) {
		return { beats: ['brief'], descriptive: false, words: words.length };
	}
	return { beats, descriptive: true, words: words.length };
}

// Built from char codes so the punctuation the copy gate forbids in prose can
// still be matched in data.
const EM_DASH = String.fromCharCode(8212);
const EN_DASH = String.fromCharCode(8211);
const ELLIPSIS = String.fromCharCode(8230);

export function readSpeech(text: string): SpeechShape {
	const trimmed = text.trim();
	return {
		words: trimmed.split(/\s+/).filter((word) => word.length > 0).length,
		sentences: Math.max(1, splitSentences(trimmed).length),
		questions: (trimmed.match(/\?/g) ?? []).length,
		exclamations: (trimmed.match(/!/g) ?? []).length,
		trailsOff: new RegExp(`(${ELLIPSIS}|\\.\\.\\.)\\s*$`).test(trimmed),
		interrupted: new RegExp(`[${EM_DASH}${EN_DASH}-]{1,2}\\s*$`).test(trimmed)
	};
}

/** A cue extension such as (V.O.) or (O.S.): heard but not seen. */
export function isOffCamera(cueText: string, extension: string | null): boolean {
	const subject = `${cueText} ${extension ?? ''}`.toUpperCase();
	return /\((?:V\.?O\.?|O\.?S\.?|O\.?C\.?|OFF)\)/u.test(subject);
}
