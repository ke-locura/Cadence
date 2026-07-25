import { z } from 'zod';
import {
	collectCharacterNames,
	deriveSceneRanges,
	hasScenePrefix,
	measureElementLines,
	parseFountain,
	sceneFingerprint,
	scriptDocumentSchema,
	US_LETTER_LAYOUT,
	type SceneHeadingElement,
	type ScreenplayElement,
	type ScriptDocument
} from '$lib/screenplay';
import {
	SceneDraftError,
	type DraftAdjacentSceneContext,
	type DraftCharacterContext,
	type DraftSceneContext,
	type DraftScenePreview,
	type PrepareSceneDraftOptions,
	type SceneDraftProvider,
	type SceneDraftProviderRequest,
	type SceneDraftProviderResult,
	type SceneDraftService
} from './types';

const PROVIDER_FOUNTAIN_LIMIT = 100_000;
const REVIEW_ITEM_LIMIT = 12;
const REVIEW_TEXT_LIMIT = 500;
const CHARACTER_CONTEXT_LIMIT = 128;
const CONTEXT_TEXT_LIMIT = 20_000;
const ADJACENT_EXCERPT_LIMIT = 1_500;

const insertableBodyTypes = new Set<ScreenplayElement['type']>([
	'action',
	'character',
	'dialogue',
	'parenthetical',
	'transition'
]);

const providerResultSchema = z
	.object({
		fountain: z.string().min(1).max(PROVIDER_FOUNTAIN_LIMIT),
		warnings: z
			.array(z.string().trim().min(1).max(REVIEW_TEXT_LIMIT))
			.max(REVIEW_ITEM_LIMIT)
			.default([]),
		continuityQuestions: z
			.array(z.string().trim().min(1).max(REVIEW_TEXT_LIMIT))
			.max(REVIEW_ITEM_LIMIT)
			.default([])
	})
	.strict();

const characterContextSchema = z
	.array(
		z
			.object({
				name: z.string().trim().min(1).max(120),
				description: z.string().trim().max(CONTEXT_TEXT_LIMIT).nullable().optional(),
				storyContext: z.string().trim().max(CONTEXT_TEXT_LIMIT).nullable().optional()
			})
			.strict()
	)
	.max(CHARACTER_CONTEXT_LIMIT);

function normalizedCharacterName(value: string): string {
	return value.trim().replace(/\s+/gu, ' ').toLocaleUpperCase('en-US');
}

function cleanOptional(value: string | null | undefined): string | null {
	const cleaned = value?.trim() ?? '';
	return cleaned.length > 0 ? cleaned : null;
}

function uniqueStrings(values: readonly string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const value of values) {
		const cleaned = value.trim();
		if (!cleaned || seen.has(cleaned)) continue;
		seen.add(cleaned);
		result.push(cleaned);
	}
	return result;
}

function containsCharacterName(value: string, characterName: string): boolean {
	const escaped = characterName.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
	return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, 'iu').test(
		normalizedCharacterName(value)
	);
}

function throwIfAborted(signal?: AbortSignal): void {
	if (!signal?.aborted) return;
	if (signal.reason instanceof Error) throw signal.reason;
	const error = new Error('Scene drafting was cancelled.');
	error.name = 'AbortError';
	throw error;
}

function headingForRange(elements: readonly ScreenplayElement[]): SceneHeadingElement {
	const heading = elements[0];
	if (heading?.type !== 'scene_heading') {
		throw new SceneDraftError('invalid_context', 'The selected scene has no valid slugline.');
	}
	return heading;
}

function screenplayExcerpt(elements: readonly ScreenplayElement[], fromEnd: boolean): string {
	const text = elements
		.slice(1)
		.filter(
			(element) =>
				!element.hidden &&
				!element.archived &&
				element.type !== 'note' &&
				element.type !== 'page_break' &&
				element.text.trim().length > 0
		)
		.map((element) => `${element.type}: ${element.text.trim()}`)
		.join('\n');
	if (text.length <= ADJACENT_EXCERPT_LIMIT) return text;
	return fromEnd
		? text.slice(text.length - ADJACENT_EXCERPT_LIMIT)
		: text.slice(0, ADJACENT_EXCERPT_LIMIT);
}

function adjacentContext(
	range: ReturnType<typeof deriveSceneRanges>[number] | undefined,
	fromEnd: boolean
): DraftAdjacentSceneContext | null {
	if (!range) return null;
	const heading = headingForRange(range.elements);
	return {
		sceneId: range.id,
		slugline: heading.text,
		whatHappens: cleanOptional(heading.metadata.summary),
		keyTakeaways: heading.metadata.keyTakeaways,
		characters: collectCharacterNames(range.elements),
		screenplayExcerpt: screenplayExcerpt(range.elements, fromEnd)
	};
}

function buildContext(
	document: ScriptDocument,
	sceneId: string,
	characterContext: readonly DraftCharacterContext[]
): {
	context: DraftSceneContext;
	allowedCharacterNames: ReadonlySet<string>;
	hasExistingBody: boolean;
} {
	const ranges = deriveSceneRanges(document);
	const index = ranges.findIndex(
		(range) => range.id === sceneId || range.headingElementId === sceneId
	);
	if (index < 0) {
		throw new SceneDraftError('scene_not_found', 'The selected scene could not be found.');
	}
	const range = ranges[index];
	const heading = headingForRange(range.elements);
	if (heading.metadata.cardStatus !== 'complete') {
		throw new SceneDraftError(
			'scene_not_complete',
			'Finish this Scene Card before preparing a draft.'
		);
	}
	if (heading.text.includes('\n') || heading.text.includes('\r')) {
		throw new SceneDraftError('invalid_context', 'The scene slugline must fit on one line.');
	}

	const parsedCharacterContext = characterContextSchema.safeParse(characterContext);
	if (!parsedCharacterContext.success) {
		throw new SceneDraftError('invalid_context', 'Character context is not valid.');
	}
	const suppliedByName = new Map<string, DraftCharacterContext>();
	for (const character of parsedCharacterContext.data) {
		const name = normalizedCharacterName(character.name);
		if (!suppliedByName.has(name)) suppliedByName.set(name, { ...character, name });
	}

	const knownCharacterNames = uniqueStrings([
		...heading.metadata.plannedCharacters.map(normalizedCharacterName),
		...collectCharacterNames(document.elements).map(normalizedCharacterName),
		...suppliedByName.keys()
	]);
	const currentSceneText = [
		heading.metadata.summary ?? '',
		...heading.metadata.keyTakeaways,
		heading.metadata.cardNotes ?? ''
	].join('\n');
	const characterNames = uniqueStrings([
		...heading.metadata.plannedCharacters.map(normalizedCharacterName),
		...collectCharacterNames(range.elements).map(normalizedCharacterName),
		...knownCharacterNames.filter((name) => containsCharacterName(currentSceneText, name))
	]);
	const allowedCharacterNames = new Set(characterNames);
	const characters = characterNames.map((name) => {
		const supplied = suppliedByName.get(name);
		return {
			name,
			description: cleanOptional(supplied?.description),
			storyContext: cleanOptional(supplied?.storyContext)
		};
	});
	const styleSamples = document.metadata.drafting.styleSamples
		.filter((sample) => sample.approved)
		.map(({ id, label, fountain }) => ({ id, label, fountain }));
	const hasExistingBody = range.elements
		.slice(1)
		.some(
			(element) =>
				!element.hidden &&
				!element.archived &&
				element.type !== 'note' &&
				element.type !== 'page_break' &&
				element.text.trim().length > 0
		);

	return {
		context: {
			sceneId: range.id,
			slugline: heading.text,
			whatHappens: cleanOptional(heading.metadata.summary),
			keyTakeaways: heading.metadata.keyTakeaways,
			notes: cleanOptional(heading.metadata.cardNotes),
			adjacentScenes: {
				previous: adjacentContext(ranges[index - 1], true),
				next: adjacentContext(ranges[index + 1], false)
			},
			characters,
			storyContext: document.metadata.drafting.storyContext.trim(),
			styleSamples,
			targetPages: {
				minimum: 0.5,
				maximum: 1.5
			}
		},
		allowedCharacterNames,
		hasExistingBody
	};
}

function normalizedFountain(source: string): string {
	const lines = source.replace(/\r\n?/gu, '\n').split('\n');
	while (lines[0]?.trim().length === 0) lines.shift();
	while (lines.at(-1)?.trim().length === 0) lines.pop();
	return `${lines.join('\n')}\n`;
}

function fountainSlugline(slugline: string): string {
	return hasScenePrefix(slugline) || slugline.startsWith('.') ? slugline : `.${slugline}`;
}

function comparableProse(value: string): string {
	return value
		.toLocaleLowerCase('en-US')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

function candidateBody(
	result: SceneDraftProviderResult,
	document: ScriptDocument,
	context: DraftSceneContext,
	allowedCharacterNames: ReadonlySet<string>
): { fountain: string; bodyElements: readonly ScreenplayElement[] } {
	const fountain = normalizedFountain(result.fountain);
	const firstLine = fountain.slice(0, fountain.indexOf('\n'));
	if (firstLine !== fountainSlugline(context.slugline)) {
		throw new SceneDraftError(
			'slugline_mismatch',
			'The prepared draft changed the scene slugline.'
		);
	}

	const parsed = parseFountain(fountain, {
		id: document.id,
		projectId: document.projectId,
		title: document.title
	});
	const headings = parsed.elements.filter((element) => element.type === 'scene_heading');
	const expectedParsedSlugline = context.slugline.startsWith('.')
		? context.slugline.slice(1).trim()
		: context.slugline;
	if (
		headings.length !== 1 ||
		headings[0]?.text !== expectedParsedSlugline ||
		parsed.elements[0]?.type !== 'scene_heading' ||
		parsed.elements.some(
			(element, index) => index > 0 && element.sceneId !== (headings[0]?.sceneId ?? headings[0]?.id)
		)
	) {
		throw new SceneDraftError(
			'not_one_scene',
			'The prepared draft must contain exactly one screenplay scene.'
		);
	}

	const bodyElements = parsed.elements.slice(1);
	for (const element of bodyElements) {
		if (!insertableBodyTypes.has(element.type)) {
			throw new SceneDraftError(
				'unsupported_element',
				'The prepared draft contains unsupported screenplay material.'
			);
		}
		if (
			element.type === 'action' &&
			/^(?:\[?warning\]?|continuity (?:question|issue)|internal flag|todo|question|flag|draft note|writer note|needs review)\s*:/iu.test(
				element.text.trim()
			)
		) {
			throw new SceneDraftError(
				'unsupported_element',
				'Review notes must stay outside the screenplay draft.'
			);
		}
		if (element.type === 'action' && cameraInstructionPattern.test(element.text.trim())) {
			throw new SceneDraftError(
				'unsupported_element',
				'The prepared draft contains a camera direction.'
			);
		}
		if (
			element.type === 'character' &&
			!allowedCharacterNames.has(normalizedCharacterName(element.metadata.name))
		) {
			throw new SceneDraftError(
				'unknown_character',
				`The prepared draft introduced an unknown character: ${element.metadata.name}.`
			);
		}
		if (
			element.type === 'dialogue' &&
			context.keyTakeaways.some((takeaway) => {
				const subtext = comparableProse(takeaway);
				const spoken = comparableProse(element.text);
				return subtext.length >= 8 && (spoken === subtext || spoken.includes(subtext));
			})
		) {
			throw new SceneDraftError(
				'unsupported_element',
				'Key Takeaways must remain subtext rather than spoken dialogue.'
			);
		}
		if (
			element.type === 'parenthetical' &&
			(element.text.trim().length > 80 ||
				!['character', 'dialogue'].includes(bodyElements[bodyElements.indexOf(element) - 1]?.type))
		) {
			throw new SceneDraftError(
				'unsupported_element',
				'The prepared draft contains an unnecessary or misplaced parenthetical.'
			);
		}
	}

	return { fountain, bodyElements };
}

function sentences(value: string): string[] {
	const result: string[] = [];
	let start = 0;
	for (let index = 0; index < value.length; index += 1) {
		if (!/[.!?]/u.test(value[index] ?? '')) continue;
		let end = index + 1;
		while (/["”']/u.test(value[end] ?? '')) end += 1;
		if (end < value.length && !/\s/u.test(value[end] ?? '')) continue;
		const sentence = value.slice(start, end).trim();
		if (sentence) result.push(sentence);
		while (end < value.length && /\s/u.test(value[end] ?? '')) end += 1;
		start = end;
		index = end - 1;
	}
	const remainder = value.slice(start).trim();
	if (remainder) result.push(remainder);
	return result;
}

function sourceBeats(value: string | null): string[] {
	if (!value) return [];
	return value
		.replace(/\r\n?/gu, '\n')
		.split(/\n+/gu)
		.flatMap((line) =>
			sentences(
				line
					.replace(/^\s*(?:[-*•]|\d+[.)])\s+/u, '')
					.replace(/[ \t]+/gu, ' ')
					.trim()
			)
		)
		.filter(Boolean);
}

function sampleParagraphSize(styleSamples: DraftSceneContext['styleSamples']): number {
	const sampleParagraphs = styleSamples.flatMap((sample) =>
		sample.fountain
			.replace(/\r\n?/gu, '\n')
			.split(/\n\s*\n/gu)
			.slice(1)
			.map((paragraph) => paragraph.trim())
			.filter(Boolean)
	);
	if (sampleParagraphs.length === 0) return 1;
	const averageSentences =
		sampleParagraphs.reduce(
			(total, paragraph) => total + Math.max(1, sentences(paragraph).length),
			0
		) / sampleParagraphs.length;
	return Math.max(1, Math.min(3, Math.round(averageSentences)));
}

function capitalizeSentence(value: string): string {
	return value.replace(/^(\p{L})/u, (letter) => letter.toLocaleUpperCase('en-US'));
}

function finishSentence(value: string): string {
	const cleaned = capitalizeSentence(value.trim().replace(/[,:;]\s*$/u, ''));
	return /[.!?]$/u.test(cleaned) ? cleaned : `${cleaned}.`;
}

function conjugateThirdPerson(verb: string): string {
	const lower = verb.toLocaleLowerCase('en-US');
	const irregular: Readonly<Record<string, string>> = {
		be: 'is',
		do: 'does',
		go: 'goes',
		have: 'has'
	};
	if (irregular[lower]) return irregular[lower];
	if (/[^aeiou]y$/u.test(lower)) return `${lower.slice(0, -1)}ies`;
	if (/(?:s|sh|ch|x|z|o)$/u.test(lower)) return `${lower}es`;
	return `${lower}s`;
}

function simplePresentFromContinuous(verb: string): string {
	const lower = verb.toLocaleLowerCase('en-US');
	const special: Readonly<Record<string, string>> = {
		being: 'be',
		coming: 'come',
		going: 'go',
		having: 'have',
		idling: 'idle',
		leaving: 'leave',
		lying: 'lie',
		making: 'make',
		moving: 'move',
		sitting: 'sit',
		taking: 'take',
		writing: 'write'
	};
	if (special[lower]) return special[lower];
	return lower.replace(/ing$/u, '').replace(/([^aeiou])\1$/u, '$1');
}

const pastToPresent: Readonly<Record<string, string>> = {
	asked: 'asks',
	began: 'begins',
	came: 'comes',
	closed: 'closes',
	crossed: 'crosses',
	did: 'does',
	entered: 'enters',
	fell: 'falls',
	flickered: 'flickers',
	glanced: 'glances',
	heard: 'hears',
	held: 'holds',
	idled: 'idles',
	left: 'leaves',
	looked: 'looks',
	moved: 'moves',
	opened: 'opens',
	paused: 'pauses',
	picked: 'picks',
	read: 'reads',
	reached: 'reaches',
	said: 'says',
	sat: 'sits',
	saw: 'sees',
	slipped: 'slips',
	stood: 'stands',
	stopped: 'stops',
	took: 'takes',
	turned: 'turns',
	waited: 'waits',
	walked: 'walks',
	watched: 'watches',
	went: 'goes'
};

const subjectPattern =
	"((?:the|a|an|this|that|these|those)\\s+(?:[\\p{L}\\p{N}'’-]+\\s+){0,3}[\\p{L}\\p{N}'’-]+|[\\p{L}][\\p{L}\\p{N}'’-]*(?:\\s+[\\p{L}][\\p{L}\\p{N}'’-]*)?)";

function normalizePresentTense(value: string): string {
	let result = value.trim();
	result = result.replace(
		new RegExp(`^${subjectPattern}\\s+will\\s+([\\p{L}'’-]+)\\b`, 'iu'),
		(match, subject: string, verb: string) => {
			const plural = /^(?:I|you|we|they|these|those)\b/iu.test(subject);
			return `${subject} ${plural ? verb.toLocaleLowerCase('en-US') : conjugateThirdPerson(verb)}`;
		}
	);
	result = result.replace(
		new RegExp(`^${subjectPattern}\\s+(?:is|are|was|were)\\s+([\\p{L}'’-]+ing)\\b`, 'iu'),
		(match, subject: string, verb: string) => {
			const base = simplePresentFromContinuous(verb);
			const plural = /^(?:I|you|we|they|these|those)\b/iu.test(subject);
			return `${subject} ${plural ? base : conjugateThirdPerson(base)}`;
		}
	);
	const pastWords = Object.keys(pastToPresent).join('|');
	result = result.replace(
		new RegExp(`^${subjectPattern}\\s+(${pastWords})\\b`, 'iu'),
		(match, subject: string, verb: string) =>
			`${subject} ${pastToPresent[verb.toLocaleLowerCase('en-US')] ?? verb}`
	);
	return finishSentence(result);
}

const cameraInstructionPattern =
	/\b(?:we (?:see|hear)|(?:the )?camera (?:pans?|moves?|pushes?|pulls?|tracks?|tilts?|zooms?|cranes?)|angle on|close(?:-?up)? on|pan (?:to|across|over)|tracking shot|dolly(?: in| out)?|pov|shot of|rack focus|zoom(?: in| out)?|tilt(?: up| down)?|crane(?: up| down)?|push in|pull back|wide on|establishing shot|handheld)\b/iu;

function cameraFreeBeat(value: string): { text: string | null; warning: string | null } {
	const withoutAudience = value.replace(/^(?:we see|we hear)\s+/iu, '');
	if (withoutAudience !== value) {
		return { text: withoutAudience, warning: null };
	}
	if (
		/^(?:the camera|camera|angle on|close(?:-?up)? on|pan to|tracking shot|dolly|pov|shot of|rack focus|zoom|tilt|crane)\b/iu.test(
			value
		)
	) {
		return {
			text: null,
			warning: `A camera instruction from What Happens was left outside the draft: ${value}`
		};
	}
	const inlineInstruction = value.search(cameraInstructionPattern);
	if (inlineInstruction >= 0) {
		const retained = value
			.slice(0, inlineInstruction)
			.replace(/(?:\s+(?:and|as|while|then)|[,;:\s-])+$/iu, '')
			.trim();
		return {
			text: retained.split(/\s+/u).length >= 3 ? retained : null,
			warning: `A camera instruction from What Happens was left outside the draft: ${value}`
		};
	}
	return { text: value, warning: null };
}

function continuityTerms(value: string): ReadonlySet<string> {
	const stopWords = new Set([
		'about',
		'after',
		'again',
		'before',
		'being',
		'could',
		'first',
		'from',
		'have',
		'into',
		'just',
		'over',
		'scene',
		'should',
		'still',
		'their',
		'there',
		'these',
		'they',
		'this',
		'those',
		'through',
		'under',
		'what',
		'when',
		'where',
		'while',
		'with',
		'would'
	]);
	return new Set(
		(value.toLocaleLowerCase('en-US').match(/[\p{L}\p{N}'’-]{4,}/gu) ?? []).filter(
			(term) => !stopWords.has(term)
		)
	);
}

function overlapScore(value: string, reference: string): number {
	const referenceTerms = continuityTerms(reference);
	let score = 0;
	for (const term of continuityTerms(value)) {
		if (referenceTerms.has(term)) score += 1;
	}
	return score;
}

function adjacentReference(scene: DraftAdjacentSceneContext | null): string {
	if (!scene) return '';
	return [
		scene.whatHappens ?? '',
		...scene.keyTakeaways,
		scene.screenplayExcerpt,
		...scene.characters
	].join('\n');
}

function orderSimultaneousClauses(
	first: string,
	second: string,
	context: DraftSceneContext,
	attempt: number
): string[] {
	const previous = adjacentReference(context.adjacentScenes.previous);
	const next = adjacentReference(context.adjacentScenes.next);
	const firstContinuity = overlapScore(first, previous) - overlapScore(first, next);
	const secondContinuity = overlapScore(second, previous) - overlapScore(second, next);
	if (firstContinuity > secondContinuity) return [first, second];
	if (secondContinuity > firstContinuity) return [second, first];
	return attempt % 2 === 0 ? [second, first] : [first, second];
}

function splitVisualClauses(value: string, context: DraftSceneContext, attempt: number): string[] {
	const withoutPunctuation = value.replace(/[.!?]\s*$/u, '').trim();
	const simultaneous = withoutPunctuation.match(/^(.+?)\s+(?:while|as)\s+(.+)$/iu);
	if (simultaneous && !/\bas if\b/iu.test(withoutPunctuation)) {
		const first = normalizePresentTense(simultaneous[1] ?? '');
		const second = normalizePresentTense(simultaneous[2] ?? '');
		return orderSimultaneousClauses(first, second, context, attempt);
	}
	const sequential = withoutPunctuation.match(/^(.+?)[,;]?\s+then\s+(.+)$/iu);
	if (sequential) {
		return [normalizePresentTense(sequential[1] ?? ''), normalizePresentTense(sequential[2] ?? '')];
	}
	const twoSubjects = withoutPunctuation.match(
		/^(.+?)\s+and\s+((?:the|a|an|this|that|she|he|they|it|[\p{Lu}][\p{L}'’-]+)\s+.+)$/u
	);
	if (twoSubjects) {
		return [
			normalizePresentTense(twoSubjects[1] ?? ''),
			normalizePresentTense(twoSubjects[2] ?? '')
		];
	}
	return [finishSentence(withoutPunctuation)];
}

type LocalDraftBlock =
	{ kind: 'action'; text: string } | { kind: 'dialogue'; character: string; text: string };

function groupActionBlocks(
	blocks: readonly LocalDraftBlock[],
	groupSize: number
): LocalDraftBlock[] {
	if (groupSize <= 1) return [...blocks];
	const grouped: LocalDraftBlock[] = [];
	let actions: string[] = [];
	const flush = (): void => {
		if (actions.length === 0) return;
		grouped.push({ kind: 'action', text: actions.join(' ') });
		actions = [];
	};
	for (const block of blocks) {
		if (block.kind === 'dialogue') {
			flush();
			grouped.push(block);
			continue;
		}
		actions.push(block.text);
		if (actions.length >= groupSize) flush();
	}
	flush();
	return grouped;
}

function prepareCardBlocks(
	context: DraftSceneContext,
	attempt: number
): { blocks: LocalDraftBlock[]; warnings: string[] } {
	const blocks: LocalDraftBlock[] = [];
	const warnings: string[] = [];
	const silent = requestsSilence(context);
	for (const beat of sourceBeats(context.whatHappens)) {
		const dialogue = explicitDialogue(beat, context.characters);
		if (dialogue) {
			if (!silent) {
				blocks.push({ kind: 'dialogue', character: dialogue.character, text: dialogue.dialogue });
			}
			continue;
		}
		const cameraFree = cameraFreeBeat(beat);
		if (cameraFree.warning) warnings.push(cameraFree.warning);
		if (!cameraFree.text) continue;
		const presentTense = normalizePresentTense(cameraFree.text);
		for (const action of splitVisualClauses(presentTense, context, attempt)) {
			blocks.push({ kind: 'action', text: action });
		}
	}

	const actionCount = blocks.filter((block) => block.kind === 'action').length;
	const sampleSize = sampleParagraphSize(context.styleSamples);
	const variationSize = attempt % 3 === 1 ? Math.min(3, sampleSize + 1) : sampleSize;
	// Rich cards can naturally reach screenplay length. Keep their visible beats
	// separate rather than compressing them below the requested page target.
	const groupSize = actionCount >= 11 ? 1 : variationSize;
	return { blocks: groupActionBlocks(blocks, groupSize), warnings };
}

function noteQuestions(value: string | null): string[] {
	if (!value) return [];
	return uniqueStrings(
		value
			.replace(/\r\n?/gu, '\n')
			.split(/\n+/gu)
			.map((line) => line.trim())
			.filter((line) => line.endsWith('?'))
	).slice(0, REVIEW_ITEM_LIMIT);
}

function explicitDialogue(
	value: string,
	characters: readonly DraftCharacterContext[]
): { character: string; dialogue: string } | null {
	const allowed = new Map(
		characters.map((character) => [normalizedCharacterName(character.name), character])
	);
	const cueMatch = value.match(/^([\p{L}][\p{L}\p{N} .'-]{0,59})\s*:\s*["“]?(.+?)["”]?$/u);
	const speechMatch = value.match(
		/^([\p{L}][\p{L}\p{N} .'-]{0,59})\s+(?:says|asks|whispers|shouts),?\s+["“](.+)["”]$/iu
	);
	const match = cueMatch ?? speechMatch;
	if (!match) return null;
	const name = normalizedCharacterName(match[1] ?? '');
	const dialogue = (match[2] ?? '').trim();
	if (!allowed.has(name) || !dialogue) return null;
	return { character: name, dialogue };
}

function requestsSilence(context: DraftSceneContext): boolean {
	return /\b(?:silent scene|no dialogue|without dialogue|wordless)\b/iu.test(
		`${context.whatHappens ?? ''}\n${context.notes ?? ''}\n${context.storyContext}`
	);
}

function stableSeed(value: string): number {
	let seed = 0;
	for (const character of value) {
		seed = (seed * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
	}
	return seed;
}

function characterForSubtext(
	context: DraftSceneContext,
	takeaway: string
): DraftCharacterContext | null {
	return (
		context.characters.find((candidate) => containsCharacterName(takeaway, candidate.name)) ??
		context.characters.find((candidate) =>
			containsCharacterName(context.whatHappens ?? '', candidate.name)
		) ??
		context.characters[0] ??
		null
	);
}

function contextualBeat(
	context: DraftSceneContext,
	attempt: number,
	takeaway: string | null
): string {
	const character = characterForSubtext(context, takeaway ?? '');
	const characterTemplates = [
		(name: string) => `${name} holds the reaction in.`,
		(name: string) => `${name} gives nothing away.`,
		(name: string) => `${name} takes a beat before moving on.`,
		(name: string) => `${name} lets the moment settle.`,
		(name: string) => `${name} stays unreadable.`,
		(name: string) => `${name} goes still for a beat.`
	];
	const neutralTemplates = [
		'The moment holds.',
		'A beat passes. Nothing changes.',
		'Nothing moves for a beat.'
	];
	const guidance = [
		takeaway ?? '',
		context.notes ?? '',
		character?.description ?? '',
		character?.storyContext ?? '',
		context.storyContext,
		adjacentReference(context.adjacentScenes.previous),
		adjacentReference(context.adjacentScenes.next)
	].join('\n');
	if (!character) {
		return neutralTemplates[(stableSeed(guidance) + attempt) % neutralTemplates.length] ?? '';
	}
	const template = characterTemplates[(stableSeed(guidance) + attempt) % characterTemplates.length];
	return template?.(character.name) ?? '';
}

function subtextActions(context: DraftSceneContext, attempt: number): string[] {
	return context.keyTakeaways.slice(0, 4).flatMap((takeaway, index) => {
		const action = contextualBeat(context, attempt + index, takeaway);
		return action ? [action] : [];
	});
}

function guidanceWarnings(notes: string | null): string[] {
	if (!notes) return [];
	return notes
		.replace(/\r\n?/gu, '\n')
		.split(/\n+/gu)
		.map((line) => line.trim())
		.filter(
			(line) =>
				line.length > 0 &&
				!line.endsWith('?') &&
				!/\b(?:silent scene|no dialogue|without dialogue|wordless)\b/iu.test(line)
		)
		.slice(0, REVIEW_ITEM_LIMIT)
		.map((line) => `Check the draft against this card note: ${line}`);
}

function adjacentQuestions(context: DraftSceneContext): string[] {
	const questions: string[] = [];
	if (context.adjacentScenes.previous) {
		const summary = cleanOptional(context.adjacentScenes.previous.whatHappens);
		questions.push(
			summary
				? `What should carry forward from ${context.adjacentScenes.previous.slugline} (${summary.replace(/[.!?]+$/u, '')})?`
				: `What should carry forward from ${context.adjacentScenes.previous.slugline}?`
		);
	}
	if (context.adjacentScenes.next) {
		const summary = cleanOptional(context.adjacentScenes.next.whatHappens);
		questions.push(
			summary
				? `What must be in place before ${context.adjacentScenes.next.slugline} (${summary.replace(/[.!?]+$/u, '')})?`
				: `What must be in place before ${context.adjacentScenes.next.slugline}?`
		);
	}
	return questions;
}

/**
 * Conservative local drafting: writer facts become action/dialogue, approved
 * samples shape rhythm, and takeaways become nonverbal beats using known names.
 */
export function createLocalSceneDraftProvider(): SceneDraftProvider {
	return {
		async prepare(request, options): Promise<SceneDraftProviderResult> {
			throwIfAborted(options?.signal);
			const prepared = prepareCardBlocks(request.context, request.attempt);
			const subtext = subtextActions(request.context, request.attempt);
			const body: string[] = [];
			for (let index = 0; index < Math.max(prepared.blocks.length, subtext.length); index += 1) {
				const block = prepared.blocks[index];
				if (block?.kind === 'dialogue') {
					body.push('', block.character, block.text);
				} else if (block) {
					body.push('', block.text);
				}
				if (subtext[index]) body.push('', subtext[index]);
			}
			if (prepared.blocks.length > 0 && subtext.length === 0 && prepared.blocks.length <= 2) {
				const variation = contextualBeat(request.context, request.attempt, null);
				if (variation) body.push('', variation);
			}
			const fountain = [fountainSlugline(request.context.slugline), ...body].join('\n');
			const warnings = [...prepared.warnings, ...guidanceWarnings(request.context.notes)];
			if (prepared.blocks.length === 0 && subtext.length === 0) {
				warnings.push('This draft contains only the slugline. Add What Happens before inserting.');
			}
			return {
				fountain,
				warnings,
				continuityQuestions: uniqueStrings([
					...noteQuestions(request.context.notes),
					...noteQuestions(cleanOptional(request.context.storyContext)),
					...adjacentQuestions(request.context)
				])
			};
		}
	};
}

function estimatedPages(bodyElements: readonly ScreenplayElement[]): number {
	const headingLines = US_LETTER_LAYOUT.elements.scene_heading.leadingLines + 1;
	const bodyLines = bodyElements.reduce((total, element) => {
		const metrics = US_LETTER_LAYOUT.elements[element.type];
		return total + metrics.leadingLines + measureElementLines(element, US_LETTER_LAYOUT).length;
	}, 0);
	return (headingLines + bodyLines) / US_LETTER_LAYOUT.linesPerPage;
}

export function createSceneDraftService(
	provider: SceneDraftProvider = createLocalSceneDraftProvider()
): SceneDraftService {
	return {
		async prepare(
			document: ScriptDocument,
			sceneId: string,
			options: PrepareSceneDraftOptions = {}
		): Promise<DraftScenePreview> {
			throwIfAborted(options.signal);
			const parsedDocument = scriptDocumentSchema.safeParse(document);
			if (!parsedDocument.success) {
				throw new SceneDraftError(
					'invalid_context',
					'The screenplay could not be prepared safely.'
				);
			}
			const safeDocument = parsedDocument.data;
			const { context, allowedCharacterNames, hasExistingBody } = buildContext(
				safeDocument,
				sceneId,
				options.characterContext ?? []
			);
			const attempt = Math.max(0, Math.floor(options.attempt ?? 0));
			const request: SceneDraftProviderRequest = { context, attempt };

			let rawResult: unknown;
			try {
				rawResult = await provider.prepare(request, { signal: options.signal });
			} catch (error) {
				if (options.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
					throw error;
				}
				throw new SceneDraftError('provider_failed', 'The scene draft could not be prepared.', {
					cause: error
				});
			}
			throwIfAborted(options.signal);

			const parsedResult = providerResultSchema.safeParse(rawResult);
			if (!parsedResult.success) {
				throw new SceneDraftError(
					'invalid_provider_response',
					'The prepared draft could not be validated.'
				);
			}
			const candidate = candidateBody(
				parsedResult.data,
				safeDocument,
				context,
				allowedCharacterNames
			);
			const warnings = [...parsedResult.data.warnings];
			if (candidate.bodyElements.length === 0) {
				warnings.push('This draft contains no screenplay body yet.');
			}
			if (hasExistingBody) {
				warnings.push(
					'This scene already has screenplay content. Inserting keeps that content and adds this draft after it.'
				);
			}
			const pages = estimatedPages(candidate.bodyElements);
			if (candidate.bodyElements.length > 0 && pages < context.targetPages.minimum) {
				warnings.push(
					'This draft is shorter than the usual half-page target. Review whether the scene needs another visible beat.'
				);
			} else if (pages > context.targetPages.maximum) {
				warnings.push(
					'This draft is longer than the usual page-and-a-half target. Keep the extra length only if the scene needs it.'
				);
			}

			return {
				sceneId: context.sceneId,
				sourceRevision: safeDocument.revision,
				sourceFingerprint: sceneFingerprint(safeDocument, context.sceneId),
				slugline: context.slugline,
				fountain: candidate.fountain,
				bodyElements: candidate.bodyElements,
				warnings: uniqueStrings(warnings),
				continuityQuestions: uniqueStrings(parsedResult.data.continuityQuestions)
			};
		}
	};
}
