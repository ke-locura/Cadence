import type { TextDirection } from '$lib/screenplay';
import { segmentKey, type TranslationSegment } from './segments';

/**
 * The translation engine: the browser's built-in on-device Translator.
 *
 * Cadence is local-first, so the screenplay is never sent to a translation
 * service. Chromium-family browsers ship an on-device model behind the
 * `Translator` global; where that global is missing the feature reports
 * itself as unsupported and the UI says so plainly instead of pretending.
 */

/** The narrow slice of the built-in Translator API that Cadence uses. */
interface BuiltInTranslator {
	translate(text: string): Promise<string>;
	destroy?(): void;
}

interface TranslatorStatic {
	availability(options: {
		sourceLanguage: string;
		targetLanguage: string;
	}): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
	create(options: {
		sourceLanguage: string;
		targetLanguage: string;
		monitor?: (monitor: EventTarget) => void;
	}): Promise<BuiltInTranslator>;
}

function builtInTranslator(): TranslatorStatic | null {
	const candidate = (globalThis as { Translator?: unknown }).Translator;
	if (!candidate || typeof candidate !== 'object') return null;
	const api = candidate as Partial<TranslatorStatic>;
	return typeof api.availability === 'function' && typeof api.create === 'function'
		? (api as TranslatorStatic)
		: null;
}

export type TranslationAvailability =
	/** No Translator API in this browser at all. */
	| 'unsupported'
	/** The API exists but cannot serve this language pair. */
	| 'unavailable'
	/** Supported, but the language pack must download first. */
	| 'downloadable'
	| 'downloading'
	| 'available';

export async function translationAvailability(
	sourceLanguage: string,
	targetLanguage: string
): Promise<TranslationAvailability> {
	const api = builtInTranslator();
	if (!api) return 'unsupported';
	try {
		return await api.availability({ sourceLanguage, targetLanguage });
	} catch {
		return 'unavailable';
	}
}

export interface TranslationSession {
	translate(text: string): Promise<string>;
	dispose(): void;
}

/**
 * Open a session for one language pair. Creating a session may trigger a
 * language-pack download; `onDownloadProgress` reports it in [0, 1].
 */
export async function createTranslationSession(
	sourceLanguage: string,
	targetLanguage: string,
	onDownloadProgress?: (fraction: number) => void
): Promise<TranslationSession> {
	const api = builtInTranslator();
	if (!api) throw new Error('Translation is not supported in this browser.');

	const translator = await api.create({
		sourceLanguage,
		targetLanguage,
		monitor(monitor) {
			monitor.addEventListener('downloadprogress', (event) => {
				const loaded = (event as ProgressEvent).loaded;
				if (typeof loaded === 'number') onDownloadProgress?.(Math.min(1, loaded));
			});
		}
	});

	return {
		translate: (text) => translator.translate(text),
		dispose: () => translator.destroy?.()
	};
}

/**
 * Translate every segment, deduplicating identical payloads: a screenplay
 * repeats itself constantly ("CUT TO:", "NIGHT", a lead's name), and each
 * distinct phrase should cost one model call, not one per occurrence.
 */
export async function translateSegments(
	session: TranslationSession,
	segments: readonly TranslationSegment[],
	onProgress?: (done: number, total: number) => void
): Promise<Map<string, string>> {
	const distinct = [...new Set(segments.map((segment) => segment.text))];
	const byText = new Map<string, string>();

	for (const [index, text] of distinct.entries()) {
		byText.set(text, await session.translate(text));
		onProgress?.(index + 1, distinct.length);
	}

	const result = new Map<string, string>();
	for (const segment of segments) {
		const translated = byText.get(segment.text);
		if (translated !== undefined) {
			result.set(segmentKey(segment), translated);
		}
	}
	return result;
}

/* Languages offered in the picker. */

export interface TranslationLanguage {
	tag: string;
	label: string;
	direction: TextDirection;
}

/**
 * A curated list rather than every BCP 47 tag: each entry is a language the
 * on-device model family actually ships packs for, named in its own language
 * so a writer recognises their target without knowing its English name.
 */
export const TRANSLATION_LANGUAGES: readonly TranslationLanguage[] = [
	{ tag: 'en', label: 'English', direction: 'ltr' },
	{ tag: 'es', label: 'Español', direction: 'ltr' },
	{ tag: 'fr', label: 'Français', direction: 'ltr' },
	{ tag: 'de', label: 'Deutsch', direction: 'ltr' },
	{ tag: 'it', label: 'Italiano', direction: 'ltr' },
	{ tag: 'pt', label: 'Português', direction: 'ltr' },
	{ tag: 'nl', label: 'Nederlands', direction: 'ltr' },
	{ tag: 'pl', label: 'Polski', direction: 'ltr' },
	{ tag: 'tr', label: 'Türkçe', direction: 'ltr' },
	{ tag: 'ru', label: 'Русский', direction: 'ltr' },
	{ tag: 'uk', label: 'Українська', direction: 'ltr' },
	{ tag: 'hi', label: 'हिन्दी', direction: 'ltr' },
	{ tag: 'bn', label: 'বাংলা', direction: 'ltr' },
	{ tag: 'ja', label: '日本語', direction: 'ltr' },
	{ tag: 'ko', label: '한국어', direction: 'ltr' },
	{ tag: 'zh', label: '中文', direction: 'ltr' },
	{ tag: 'vi', label: 'Tiếng Việt', direction: 'ltr' },
	{ tag: 'th', label: 'ไทย', direction: 'ltr' },
	{ tag: 'ar', label: 'العربية', direction: 'rtl' },
	{ tag: 'he', label: 'עברית', direction: 'rtl' },
	{ tag: 'fa', label: 'فارسی', direction: 'rtl' },
	{ tag: 'ur', label: 'اردو', direction: 'rtl' }
];

export function languageFor(tag: string): TranslationLanguage | undefined {
	return TRANSLATION_LANGUAGES.find((language) => language.tag === tag);
}

/** Direction for a target tag; unknown tags fall back to left-to-right. */
export function directionFor(tag: string): TextDirection {
	return languageFor(tag)?.direction ?? 'ltr';
}
