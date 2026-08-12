import {
	parseSceneHeading,
	formatSceneHeading,
	scriptDocumentSchema,
	type ScreenplayElement,
	type ScriptDocument,
	type TextDirection
} from '$lib/screenplay';

/**
 * Structure-preserving screenplay translation.
 *
 * The rule that everything here follows: screenplay syntax is not prose, so it
 * is never given to a translator. Scene-heading prefixes (INT./EXT.), character
 * extensions (V.O.), the parentheses around a parenthetical, the colon after a
 * transition, page breaks and the title page are all held out of the payload
 * and reassembled around the translated text afterwards. A translation can
 * therefore change every word a reader sees while the document's structure,
 * element identities, scene links and formatting stay byte-for-byte intact.
 */

/** Element kinds that carry translatable prose. */
export type TranslatableKind =
	| 'scene_heading'
	| 'action'
	| 'character'
	| 'dialogue'
	| 'parenthetical'
	| 'transition'
	| 'shot'
	| 'note'
	| 'act_break'
	| 'title_page_field';

/**
 * Scene headings split into parts so the translator sees "ABANDONED CHURCH"
 * and "NIGHT" as separate phrases rather than one hyphenated compound it will
 * mangle. `whole` is every other kind's single payload.
 */
export type SegmentPart = 'whole' | 'location' | 'timeOfDay';

export interface TranslationSegment {
	elementId: string;
	kind: TranslatableKind;
	part: SegmentPart;
	/** The translatable payload, with screenplay syntax already held out. */
	text: string;
}

export interface ExtractOptions {
	/**
	 * Character names are proper nouns, and production convention keeps them
	 * stable across language versions, so they stay untouched unless the
	 * writer explicitly asks.
	 */
	translateCharacterNames?: boolean;
	/**
	 * Translate the descriptive parts of the title page.
	 *
	 * Off by default, and narrow when on: the work's title and the author's name
	 * are identity rather than prose, and a writer who finds their own name
	 * translated has been told something false about who wrote the screenplay.
	 * Only the fields that are wording - the subtitle, the draft description, the
	 * contact block's prose - are offered.
	 */
	translateTitlePage?: boolean;
}

/**
 * Title-page fields that are identity and are never translated, even when
 * title-page translation is on.
 */
const IDENTITY_FIELDS = new Set(['title', 'author', 'contact', 'copyright']);

function hasText(value: string | null | undefined): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

/** Pull every translatable payload out of the document, in document order. */
export function extractSegments(
	document: ScriptDocument,
	options: ExtractOptions = {}
): TranslationSegment[] {
	const segments: TranslationSegment[] = [];

	for (const element of document.elements) {
		switch (element.type) {
			case 'scene_heading': {
				// The parser, not a guess, decides what is prefix and what is prose.
				const parsed = parseSceneHeading(element.text);
				if (hasText(parsed.location)) {
					segments.push({
						elementId: element.id,
						kind: 'scene_heading',
						part: 'location',
						text: parsed.location
					});
				}
				if (hasText(parsed.timeOfDay)) {
					segments.push({
						elementId: element.id,
						kind: 'scene_heading',
						part: 'timeOfDay',
						text: parsed.timeOfDay
					});
				}
				break;
			}
			case 'character': {
				if (options.translateCharacterNames && hasText(element.metadata.name)) {
					// The extension lives in metadata, so the name is the whole payload.
					segments.push({
						elementId: element.id,
						kind: 'character',
						part: 'whole',
						text: element.metadata.name.trim()
					});
				}
				break;
			}
			case 'parenthetical': {
				// "(whispering)" translates as "whispering"; the wrapping is syntax.
				const inner = element.text.trim().replace(/^\(/, '').replace(/\)$/, '');
				if (hasText(inner)) {
					segments.push({
						elementId: element.id,
						kind: 'parenthetical',
						part: 'whole',
						text: inner
					});
				}
				break;
			}
			case 'transition': {
				// "SMASH CUT TO:" translates as "SMASH CUT TO"; the colon is syntax.
				const body = element.text.trim().replace(/:$/, '');
				if (hasText(body)) {
					segments.push({ elementId: element.id, kind: 'transition', part: 'whole', text: body });
				}
				break;
			}
			case 'action':
			case 'dialogue':
			case 'shot':
			case 'note':
			case 'act_break': {
				if (hasText(element.text)) {
					segments.push({
						elementId: element.id,
						kind: element.type,
						part: 'whole',
						text: element.text.trim()
					});
				}
				break;
			}
			case 'title_page_field': {
				if (
					options.translateTitlePage &&
					!IDENTITY_FIELDS.has(element.metadata.field) &&
					hasText(element.text)
				) {
					segments.push({
						elementId: element.id,
						kind: 'title_page_field',
						part: 'whole',
						text: element.text.trim()
					});
				}
				break;
			}
			// Page breaks carry no prose.
			case 'page_break':
				break;
		}
	}

	return segments;
}

/** A translated segment keyed back to its element and part. */
export type TranslatedSegments = ReadonlyMap<string, string>;

export function segmentKey(segment: Pick<TranslationSegment, 'elementId' | 'part'>): string {
	return `${segment.elementId} ${segment.part}`;
}

/**
 * Which scene each segment sits in, one-based, for progress the writer can
 * place: "scene 47 of 149" locates the work in the script, where "1,842 of
 * 4,102 passages" only locates it in the job.
 */
export function sceneIndexByKey(
	document: ScriptDocument,
	segments: readonly TranslationSegment[]
): Map<string, number> {
	const ordinalByScene = new Map<string, number>();
	let ordinal = 0;
	for (const element of document.elements) {
		if (element.type !== 'scene_heading') continue;
		const sceneId = element.sceneId ?? element.id;
		if (!ordinalByScene.has(sceneId)) ordinalByScene.set(sceneId, (ordinal += 1));
	}

	const sceneByElement = new Map<string, number>();
	for (const element of document.elements) {
		const sceneId = element.sceneId;
		if (sceneId && ordinalByScene.has(sceneId)) {
			sceneByElement.set(element.id, ordinalByScene.get(sceneId)!);
		}
	}

	const byKey = new Map<string, number>();
	for (const segment of segments) {
		const index = sceneByElement.get(segment.elementId);
		if (index !== undefined) byKey.set(segmentKey(segment), index);
	}
	return byKey;
}

/** Total scenes in the document, for the denominator of that message. */
export function sceneCount(document: ScriptDocument): number {
	const ids = new Set<string>();
	for (const element of document.elements) {
		if (element.type === 'scene_heading') ids.add(element.sceneId ?? element.id);
	}
	return ids.size;
}

export interface ApplyOptions extends ExtractOptions {
	/** BCP 47 tag the document is being translated into, e.g. "fr". */
	targetLanguage: string;
	targetDirection: TextDirection;
}

/**
 * Rebuild the document with translated payloads in place of the originals.
 *
 * Every element keeps its identity, order, metadata links and formatting; only
 * text (and the text-derived scene-heading metadata) changes. A segment with no
 * translation keeps its original text, so a partial translation is still a
 * valid document rather than one with holes.
 */
export function applySegments(
	document: ScriptDocument,
	translations: TranslatedSegments,
	options: ApplyOptions
): ScriptDocument {
	const locale = options.targetLanguage;
	const upper = (value: string) => value.toLocaleUpperCase(locale);
	const translatedFor = (element: ScreenplayElement, part: SegmentPart): string | undefined =>
		translations.get(segmentKey({ elementId: element.id, part }));

	const elements = document.elements.map((element): ScreenplayElement => {
		switch (element.type) {
			case 'scene_heading': {
				const parsed = parseSceneHeading(element.text);
				const location = translatedFor(element, 'location') ?? parsed.location;
				const timeOfDay = translatedFor(element, 'timeOfDay') ?? parsed.timeOfDay;
				if (location === parsed.location && timeOfDay === parsed.timeOfDay) return element;
				const text = formatSceneHeading({
					interiorExterior: parsed.interiorExterior,
					location: location ? upper(location) : null,
					timeOfDay: timeOfDay ? upper(timeOfDay) : null
				});
				return {
					...element,
					text,
					// The inspector reads these fields, so they move with the text.
					metadata: {
						...element.metadata,
						location: location ? upper(location) : null,
						timeOfDay: timeOfDay ? upper(timeOfDay) : null
					}
				};
			}
			case 'character': {
				const name = translatedFor(element, 'whole');
				if (!name) return element;
				return {
					...element,
					text: upper(name),
					metadata: { ...element.metadata, name: upper(name) }
				};
			}
			case 'parenthetical': {
				const inner = translatedFor(element, 'whole');
				if (!inner) return element;
				return { ...element, text: `(${inner})` };
			}
			case 'transition': {
				const body = translatedFor(element, 'whole');
				if (!body) return element;
				const hadColon = element.text.trim().endsWith(':');
				return { ...element, text: `${upper(body)}${hadColon ? ':' : ''}` };
			}
			case 'shot':
			case 'act_break': {
				const text = translatedFor(element, 'whole');
				// Shots and act breaks are conventionally set in capitals.
				return text ? { ...element, text: upper(text) } : element;
			}
			case 'action':
			case 'dialogue':
			case 'note':
			case 'title_page_field': {
				const text = translatedFor(element, 'whole');
				return text ? { ...element, text } : element;
			}
			default:
				return element;
		}
	});

	// Parsed rather than cast: if reassembly ever produced an invalid document,
	// this is where it fails, not in the editor that opens the copy.
	return scriptDocumentSchema.parse({
		...document,
		elements,
		language: options.targetLanguage,
		direction: options.targetDirection
	});
}
