/**
 * What a translation backend is, and what it can honestly claim.
 *
 * The reason this abstraction exists is not extensibility for its own sake. It
 * is that the two kinds of backend differ in a way the writer must be told
 * about, and burying that difference behind one function would be a lie told by
 * the architecture.
 *
 * The browser's on-device translator takes a string and returns a string. There
 * is no parameter for who is speaking, what scene it is, or that the line is
 * sarcastic - so no amount of context Cadence assembles can reach it. It is
 * private and it is free and it preserves structure perfectly, and it will
 * translate "Yeah, right." as agreement.
 *
 * A contextual backend accepts the surrounding scene, the speaker's voice
 * profile and the register reading, and can therefore choose. It is the only
 * kind that can meet the bar this feature is aimed at, and it is also the kind
 * that sends the screenplay somewhere.
 *
 * `TranslationCapabilities` is how a provider states which it is, and every
 * claim the interface makes to the writer is derived from it rather than
 * assumed.
 */

import type { RegisterReading } from './register';
import type { CharacterVoice } from './voice';
import type { TranslatableKind } from './segments';

export type TranslationMode = 'natural' | 'faithful' | 'localized';

export const TRANSLATION_MODES: readonly TranslationMode[] = ['natural', 'faithful', 'localized'];

export const TRANSLATION_MODE_META: Record<
	TranslationMode,
	{ label: string; description: string }
> = {
	natural: {
		label: 'Natural',
		description: 'Dialogue that sounds like it was written in the target language.'
	},
	faithful: {
		label: 'Faithful',
		description: 'Stays close to the source wording, even where it reads as translated.'
	},
	localized: {
		label: 'Localised',
		description: 'Adapts idiom and slang for the target audience. Plot meaning never changes.'
	}
};

/** What a provider can actually do. Every UI claim is derived from this. */
export interface TranslationCapabilities {
	/**
	 * True when the provider accepts surrounding context. False for anything
	 * whose signature is string in, string out.
	 */
	context: boolean;
	/** True when the provider distinguishes the three translation modes. */
	modes: boolean;
	/** True when the screenplay never leaves the device. */
	onDevice: boolean;
	/**
	 * Where the text goes, named, for providers where it goes anywhere. Null
	 * when it does not leave the device. This is what the privacy notice prints,
	 * so it is a required part of being a provider rather than a UI string.
	 */
	destination: string | null;
	/** Passages per request the provider prefers. */
	batchSize: number;
}

/** One passage to translate, with everything known about it. */
export interface TranslationRequest {
	/** Stable key back to the segment, so output can be reassembled exactly. */
	key: string;
	text: string;
	kind: TranslatableKind;
	/** Who is speaking. Null for action, headings and transitions. */
	speaker: string | null;
	/** The speaker's measured voice, when there is a speaker. */
	voice?: CharacterVoice | null;
	/** What the source line is written in: slang, idiom, profanity, sarcasm. */
	register?: RegisterReading;
	/** The scene this sits in, as the heading reads. */
	sceneHeading?: string | null;
	/** The line before and the line after, for continuity. */
	previousLine?: string | null;
	nextLine?: string | null;
	/** The parenthetical attached to this line, if any. */
	direction?: string | null;
	/** Renderings already fixed for recurring terms in this passage. */
	terms?: ReadonlyArray<{ source: string; target: string }>;
}

export interface TranslationResult {
	key: string;
	text: string;
	/**
	 * The provider's own confidence, in [0, 1], where it reports one.
	 *
	 * Absent rather than invented when the provider does not say. A confidence
	 * of 1 that Cadence made up would defeat the review pass it feeds.
	 */
	confidence?: number;
	/** An alternate rendering, where the provider offers one. */
	alternate?: string;
}

export interface TranslationJobSettings {
	sourceLanguage: string;
	targetLanguage: string;
	mode: TranslationMode;
	/** Screenplay title, as scene-level context. */
	title?: string;
}

/**
 * A translation backend.
 *
 * `translateBatch` is the only required operation. Everything else the pipeline
 * needs - dedup, ordering, reassembly, checkpointing - is Cadence's job, so a
 * provider stays as small as the thing it wraps.
 */
export interface TranslationProvider {
	readonly id: string;
	readonly label: string;
	readonly capabilities: TranslationCapabilities;

	/** Whether this provider can serve the pair at all, checked before starting. */
	supportsLanguagePair(source: string, target: string): Promise<boolean>;

	/**
	 * Prepare for a run. Where a provider needs a session or a model download,
	 * this is where it happens; `onProgress` reports preparation in [0, 1].
	 */
	prepare?(
		settings: TranslationJobSettings,
		onProgress?: (fraction: number) => void
	): Promise<void>;

	/**
	 * Translate a batch, returning one result per request.
	 *
	 * A provider may return fewer results than requested only by throwing. A
	 * silently short batch would appear downstream as passages that kept their
	 * source text, which is the failure this feature most needs to avoid.
	 */
	translateBatch(
		requests: readonly TranslationRequest[],
		settings: TranslationJobSettings,
		signal?: AbortSignal
	): Promise<readonly TranslationResult[]>;

	/** Release anything `prepare` acquired. */
	dispose?(): void;
}

/**
 * What the interface is allowed to say about a provider.
 *
 * Centralised so the claim and the capability cannot drift apart. Rule 37 of
 * the brief - do not call it professional translation because an API returned
 * text - is enforced here rather than trusted to whoever writes the markup.
 */
export interface ProviderClaim {
	/** One line naming what this provider does. Never "100% accurate". */
	headline: string;
	/** Where the screenplay goes. Always shown before a run starts. */
	privacy: string;
	/** What this provider cannot do, when there is something. Null when there isn't. */
	limitation: string | null;
}

export function claimFor(provider: TranslationProvider): ProviderClaim {
	const { capabilities: caps } = provider;

	const privacy = caps.onDevice
		? 'The screenplay stays on this device.'
		: `Your screenplay will be sent to ${caps.destination ?? 'the configured provider'}.`;

	if (!caps.context) {
		return {
			headline: 'Full screenplay translation, structure preserved.',
			privacy,
			limitation:
				'This translator reads one passage at a time and cannot see who is speaking or what came before. Idiom, sarcasm, slang and the force of profanity are likely to be flattened. Cadence flags those lines for review rather than presenting them as finished.'
		};
	}

	return {
		headline: 'Context-aware translation, structure preserved.',
		privacy,
		limitation: null
	};
}

/**
 * Choose between the providers that are available.
 *
 * Contextual providers win on quality, but never silently: a provider that
 * sends the screenplay somewhere is only ever chosen when the writer has
 * configured and consented to it, which is why `consented` is a parameter here
 * rather than a property of the provider.
 */
export function preferredProvider(
	providers: readonly TranslationProvider[],
	options: { consentedProviderIds?: readonly string[] } = {}
): TranslationProvider | null {
	const consented = new Set(options.consentedProviderIds ?? []);
	const usable = providers.filter(
		(provider) => provider.capabilities.onDevice || consented.has(provider.id)
	);
	if (usable.length === 0) return null;
	return (
		usable.find((provider) => provider.capabilities.context) ??
		usable.find((provider) => provider.capabilities.onDevice) ??
		usable[0]
	);
}
