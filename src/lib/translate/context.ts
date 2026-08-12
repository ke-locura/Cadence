/**
 * Turning a segment into a request a provider can reason about.
 *
 * The pipeline knows a great deal about each passage - who says it, in what
 * scene, after what line, in what register, with which recurring terms in it -
 * and this is where that becomes the payload described in the brief. Providers
 * that accept context receive all of it; providers that do not receive the same
 * object and use only `text`, which is why building it is cheap enough to do
 * unconditionally.
 *
 * The screenplay's syntax is deliberately not in here. Scene-heading prefixes,
 * the parentheses around a parenthetical and the colon after a transition were
 * already held out by `extractSegments`, and Cadence reassembles them
 * afterwards. A provider is asked to translate language, never formatting.
 */

import type { ScriptDocument } from '$lib/screenplay';
import { readRegister, type RegisterReading } from './register';
import { segmentKey, type TranslationSegment } from './segments';
import type { TranslationRequest } from './provider';
import type { Glossary } from './terminology';
import type { VoiceProfiles } from './voice';

/** Everything about a document that context assembly needs, computed once. */
export interface DocumentContext {
	/** Scene heading text by scene id, for naming where a passage happens. */
	headingByScene: ReadonlyMap<string, string>;
	/** Character name by character element id. */
	nameByCharacter: ReadonlyMap<string, string>;
	/** The parenthetical immediately before a dialogue element, by element id. */
	directionByElement: ReadonlyMap<string, string>;
	/** Neighbouring spoken lines, by element id. */
	previousByElement: ReadonlyMap<string, string>;
	nextByElement: ReadonlyMap<string, string>;
	/** The register reading for each element's text, computed once. */
	registerByElement: ReadonlyMap<string, RegisterReading>;
}

/**
 * Walk the document once and record everything context needs.
 *
 * One pass rather than a lookup per segment: a 150-page screenplay has several
 * thousand elements, and resolving each speaker by scanning would make context
 * assembly quadratic on exactly the scripts where it matters most.
 */
export function buildDocumentContext(document: ScriptDocument): DocumentContext {
	const headingByScene = new Map<string, string>();
	const nameByCharacter = new Map<string, string>();
	const directionByElement = new Map<string, string>();
	const previousByElement = new Map<string, string>();
	const nextByElement = new Map<string, string>();
	const registerByElement = new Map<string, RegisterReading>();

	for (const element of document.elements) {
		if (element.type === 'scene_heading' && element.sceneId) {
			headingByScene.set(element.sceneId, element.text.trim());
		}
		if (element.type === 'character' && element.metadata.name.trim()) {
			nameByCharacter.set(element.id, element.metadata.name.trim());
		}
	}

	// Parentheticals attach to the dialogue that follows them, which is where a
	// direction like "(sarcastic)" has to reach for sarcasm to be detected.
	const live = document.elements.filter((element) => !element.archived);
	for (const [index, element] of live.entries()) {
		if (element.type !== 'parenthetical') continue;
		const next = live[index + 1];
		if (next?.type === 'dialogue') {
			directionByElement.set(next.id, element.text.trim().replace(/^\(/, '').replace(/\)$/, ''));
		}
	}

	const spoken = live.filter((element) => element.type === 'dialogue' && element.text.trim());
	for (const [index, element] of spoken.entries()) {
		const previous = spoken[index - 1];
		const next = spoken[index + 1];
		if (previous) previousByElement.set(element.id, previous.text.trim());
		if (next) nextByElement.set(element.id, next.text.trim());
	}

	for (const element of live) {
		const text = element.text.trim();
		if (!text) continue;
		if (
			element.type === 'dialogue' ||
			element.type === 'action' ||
			element.type === 'parenthetical'
		) {
			registerByElement.set(
				element.id,
				readRegister(text, { direction: directionByElement.get(element.id) ?? null })
			);
		}
	}

	return {
		headingByScene,
		nameByCharacter,
		directionByElement,
		previousByElement,
		nextByElement,
		registerByElement
	};
}

export interface RequestOptions {
	document: ScriptDocument;
	context: DocumentContext;
	voices: VoiceProfiles;
	glossary: Glossary;
}

/**
 * Build the request for one segment.
 *
 * Context is attached only where it is true. A scene heading has no speaker and
 * no previous line, and inventing empty ones would tell a contextual provider
 * that the passage is spoken by nobody in silence rather than that it is a
 * heading.
 */
export function buildRequest(
	segment: TranslationSegment,
	options: RequestOptions
): TranslationRequest {
	const { document, context, voices, glossary } = options;
	const element = document.elements.find((candidate) => candidate.id === segment.elementId);

	const request: TranslationRequest = {
		key: segmentKey(segment),
		text: segment.text,
		kind: segment.kind,
		speaker: null
	};

	if (!element) return request;

	const speaker = element.characterId
		? (context.nameByCharacter.get(element.characterId) ?? null)
		: null;
	const sceneHeading = element.sceneId
		? (context.headingByScene.get(element.sceneId) ?? null)
		: null;
	const register = context.registerByElement.get(element.id);
	const direction = context.directionByElement.get(element.id) ?? null;

	const terms = glossary
		.entries()
		.filter((entry) => segment.text.toLowerCase().includes(entry.source.toLowerCase()));

	return {
		...request,
		speaker,
		voice: speaker ? (voices.get(speaker) ?? null) : null,
		register,
		sceneHeading,
		previousLine: context.previousByElement.get(element.id) ?? null,
		nextLine: context.nextByElement.get(element.id) ?? null,
		direction,
		terms: terms.length > 0 ? terms : undefined
	};
}
