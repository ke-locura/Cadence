/**
 * How each character talks, measured from the source screenplay.
 *
 * A profile is built once, from every line a character speaks, and handed to
 * providers that accept context so that later lines are translated as the same
 * person who spoke the earlier ones. Two characters in the same scene should not
 * come out of a translation sounding like one narrator with two names.
 *
 * Everything here is measured rather than guessed. `formality` is a count of
 * contractions and slang against sentence length, not an opinion about the
 * character. A provider that ignores context ignores all of it, which is why
 * `describeVoice` exists: it is also what the review panel shows the writer.
 */

import type { ScreenplayElement, ScriptDocument } from '$lib/screenplay';
import { readRegister, profanityIntensity } from './register';

export interface CharacterVoice {
	/** Canonical name, exactly as `character` metadata records it. */
	name: string;
	lineCount: number;
	wordCount: number;
	/** Mean words per speech. Short is clipped; long is expansive or formal. */
	averageLineWords: number;
	/** Share of lines carrying a contraction, in [0, 1]. */
	contractionRate: number;
	/** Share of lines carrying slang, in [0, 1]. */
	slangRate: number;
	/** Strongest profanity this character uses: 0 none, 3 strongest. */
	profanity: 0 | 1 | 2 | 3;
	/** Share of lines carrying profanity, in [0, 1]. */
	profanityRate: number;
	/** Share of lines that are questions, in [0, 1]. */
	questionRate: number;
	/** Share of lines broken off mid-sentence, in [0, 1]. */
	interruptionRate: number;
	/** 0 is street-casual, 1 is formal. Derived, see `formalityOf`. */
	formality: number;
	/** Phrases this character says more than once. Their verbal signature. */
	recurringPhrases: readonly string[];
}

export type VoiceProfiles = ReadonlyMap<string, CharacterVoice>;

const WORD = /[\p{L}\p{N}']+/gu;

function words(text: string): string[] {
	return text.toLowerCase().match(WORD) ?? [];
}

/**
 * Formality from measurements rather than a label.
 *
 * Contractions and slang pull down, sentence length pulls up, profanity pulls
 * down hardest. Clamped so a single obscenity does not put a professor in the
 * gutter.
 */
function formalityOf(input: {
	contractionRate: number;
	slangRate: number;
	profanityRate: number;
	averageLineWords: number;
}): number {
	const lengthLift = Math.min(1, input.averageLineWords / 26);
	const score =
		0.5 +
		lengthLift * 0.5 -
		input.contractionRate * 0.3 -
		input.slangRate * 0.4 -
		input.profanityRate * 0.5;
	return Math.max(0, Math.min(1, Number(score.toFixed(3))));
}

/** Phrases of three or more words that a character repeats. */
function recurringPhrases(lines: readonly string[], limit = 4): string[] {
	const counts = new Map<string, number>();
	for (const line of lines) {
		const tokens = words(line);
		for (let size = 3; size <= 5; size += 1) {
			for (let start = 0; start + size <= tokens.length; start += 1) {
				const phrase = tokens.slice(start, start + size).join(' ');
				counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
			}
		}
	}
	return [...counts.entries()]
		.filter(([, count]) => count > 1)
		.sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
		.slice(0, limit)
		.map(([phrase]) => phrase);
}

/**
 * Build a profile for every speaking character.
 *
 * Attribution runs off `characterId`, which the document model already carries
 * on every element, rather than re-walking the script to work out who is
 * speaking. Lines whose speaker cannot be resolved are counted for nobody
 * instead of being attributed to whoever spoke last.
 */
export function buildVoiceProfiles(document: ScriptDocument): VoiceProfiles {
	const namesById = new Map<string, string>();
	for (const element of document.elements) {
		if (element.type === 'character' && element.metadata.name.trim().length > 0) {
			namesById.set(element.id, element.metadata.name.trim());
		}
	}

	const linesByName = new Map<string, string[]>();
	for (const element of document.elements) {
		if (element.type !== 'dialogue' || element.archived) continue;
		const text = element.text.trim();
		if (text.length === 0) continue;
		const name = element.characterId ? namesById.get(element.characterId) : undefined;
		if (!name) continue;
		const bucket = linesByName.get(name);
		if (bucket) bucket.push(text);
		else linesByName.set(name, [text]);
	}

	const profiles = new Map<string, CharacterVoice>();
	for (const [name, lines] of linesByName) {
		const lineCount = lines.length;
		const wordCount = lines.reduce((total, line) => total + words(line).length, 0);

		let contractions = 0;
		let slang = 0;
		let profane = 0;
		let questions = 0;
		let interruptions = 0;
		let strongest: 0 | 1 | 2 | 3 = 0;

		for (const line of lines) {
			const reading = readRegister(line);
			if (reading.flags.includes('contraction')) contractions += 1;
			if (reading.flags.includes('slang')) slang += 1;
			if (reading.flags.includes('interruption')) interruptions += 1;
			if (line.includes('?')) questions += 1;
			const intensity = profanityIntensity(line);
			if (intensity > 0) {
				profane += 1;
				if (intensity > strongest) strongest = intensity;
			}
		}

		const rate = (count: number) => Number((count / lineCount).toFixed(3));
		const averageLineWords = Number((wordCount / lineCount).toFixed(2));
		const contractionRate = rate(contractions);
		const slangRate = rate(slang);
		const profanityRate = rate(profane);

		profiles.set(name, {
			name,
			lineCount,
			wordCount,
			averageLineWords,
			contractionRate,
			slangRate,
			profanity: strongest,
			profanityRate,
			questionRate: rate(questions),
			interruptionRate: rate(interruptions),
			formality: formalityOf({
				contractionRate,
				slangRate,
				profanityRate,
				averageLineWords
			}),
			recurringPhrases: recurringPhrases(lines)
		});
	}

	return profiles;
}

/**
 * The profile as a sentence a translation model can act on.
 *
 * Prose rather than numbers, because "speaks in short, clipped lines" is an
 * instruction a model can follow and `averageLineWords: 4.2` is not.
 */
export function describeVoice(voice: CharacterVoice): string {
	const parts: string[] = [];

	if (voice.averageLineWords <= 6) parts.push('speaks in short, clipped lines');
	else if (voice.averageLineWords >= 24) parts.push('speaks in long, unhurried sentences');
	else parts.push('speaks in ordinary conversational lengths');

	if (voice.formality >= 0.7) parts.push('formal, precise diction');
	else if (voice.formality <= 0.3) parts.push('casual, colloquial diction');

	if (voice.slangRate >= 0.25) parts.push('uses slang freely');
	if (voice.contractionRate >= 0.5) parts.push('contracts constantly');
	else if (voice.contractionRate <= 0.05 && voice.lineCount >= 4) {
		parts.push('rarely contracts, which reads as careful or cold');
	}

	if (voice.profanity === 3) parts.push('swears hard, and the force is part of the character');
	else if (voice.profanity === 2) parts.push('swears moderately');
	else if (voice.profanity === 1) parts.push('mild oaths only');

	if (voice.questionRate >= 0.4) parts.push('asks a great many questions');
	if (voice.interruptionRate >= 0.2) parts.push('is often cut off mid-sentence');
	if (voice.recurringPhrases.length > 0) {
		parts.push(`repeats: ${voice.recurringPhrases.map((phrase) => `"${phrase}"`).join(', ')}`);
	}

	return `${voice.name} ${parts.join('; ')}.`;
}

/** The speaking character for an element, or null when nobody is speaking. */
export function speakerOf(
	document: ScriptDocument,
	element: Pick<ScreenplayElement, 'characterId'>
): string | null {
	if (!element.characterId) return null;
	for (const candidate of document.elements) {
		if (candidate.id === element.characterId && candidate.type === 'character') {
			return candidate.metadata.name.trim() || null;
		}
	}
	return null;
}
