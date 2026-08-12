/**
 * The browser's built-in on-device translator, as a provider.
 *
 * This wraps the engine Cadence already had. It is the private option: the
 * screenplay never leaves the machine, there is no account and no key, and it
 * works offline once the language pack is down.
 *
 * Its capabilities say `context: false`, and that is the important line in the
 * file. The API is `translate(text) => text`. There is nowhere to put the
 * speaker, the scene, or the fact that the line is sarcastic, so the context
 * Cadence assembles is not passed here and is not pretended about. Everything
 * downstream - the review flags, the wording in the dialog - reads that flag
 * rather than assuming.
 */

import {
	createTranslationSession,
	translationAvailability,
	type TranslationSession
} from '../engine';
import type {
	TranslationCapabilities,
	TranslationJobSettings,
	TranslationProvider,
	TranslationRequest,
	TranslationResult
} from '../provider';

const CAPABILITIES: TranslationCapabilities = {
	context: false,
	modes: false,
	onDevice: true,
	destination: null,
	/**
	 * The underlying call takes one string, so this is a checkpoint interval
	 * rather than a real batch: the job hands over this many passages, and a
	 * cancel or a failure costs at most this much work.
	 */
	batchSize: 24
};

export class OnDeviceTranslationProvider implements TranslationProvider {
	readonly id = 'on-device';
	readonly label = 'On-device translator';
	readonly capabilities = CAPABILITIES;

	private session: TranslationSession | null = null;

	async supportsLanguagePair(source: string, target: string): Promise<boolean> {
		const availability = await translationAvailability(source, target);
		return availability !== 'unsupported' && availability !== 'unavailable';
	}

	async prepare(
		settings: TranslationJobSettings,
		onProgress?: (fraction: number) => void
	): Promise<void> {
		const availability = await translationAvailability(
			settings.sourceLanguage,
			settings.targetLanguage
		);
		if (availability === 'unsupported') {
			throw new Error(
				'This browser does not include the on-device translator. Chrome or Edge 138 and newer do; the screenplay never leaves this device either way.'
			);
		}
		if (availability === 'unavailable') {
			throw new Error(
				'This browser cannot translate that language pair on this device. The screenplay is untouched.'
			);
		}
		this.dispose();
		this.session = await createTranslationSession(
			settings.sourceLanguage,
			settings.targetLanguage,
			onProgress
		);
	}

	async translateBatch(
		requests: readonly TranslationRequest[],
		_settings: TranslationJobSettings,
		signal?: AbortSignal
	): Promise<readonly TranslationResult[]> {
		const session = this.session;
		if (!session) throw new Error('The translator was not prepared before use.');

		const results: TranslationResult[] = [];
		for (const request of requests) {
			// Checked per passage rather than per batch so a cancel lands promptly
			// on a long batch instead of after it.
			if (signal?.aborted) throw new DOMException('Translation cancelled.', 'AbortError');
			const text = await session.translate(request.text);
			// No confidence is reported, because the API does not report one and a
			// number invented here would defeat the review pass that reads it.
			results.push({ key: request.key, text });
		}
		return results;
	}

	dispose(): void {
		this.session?.dispose();
		this.session = null;
	}
}
