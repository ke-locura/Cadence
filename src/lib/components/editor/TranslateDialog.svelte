<script lang="ts">
	import { onDestroy } from 'svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import type { Project } from '$lib/project/types';
	import type { ScriptDocument } from '$lib/screenplay';
	import { PROJECT_TITLE_MAX_LENGTH } from '$lib/project/types';
	import {
		applySegments,
		createTranslationSession,
		directionFor,
		extractSegments,
		languageFor,
		segmentKey,
		translateSegments,
		translationAvailability,
		TRANSLATION_LANGUAGES,
		type TranslationAvailability,
		type TranslationSession
	} from '$lib/translate';
	import { duplicateProjectWithDocument } from '$lib/stores/project-store';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	/**
	 * Translate the open screenplay into a new copy.
	 *
	 * Two commitments shape this dialog. The screenplay never leaves the device:
	 * the engine is the browser's on-device translator, and where the browser
	 * does not ship one the dialog says so instead of quietly falling back to a
	 * network service. And the original is never touched: translation always
	 * lands in a new project, so the worst a bad translation can cost is the
	 * copy it arrived in.
	 */

	interface Props {
		project: Project;
		document: ScriptDocument;
		onclose: () => void;
		/** Called with the freshly created copy; the caller decides where to go. */
		oncreated: (translated: Project) => void | Promise<void>;
	}

	let { project, document: script, onclose, oncreated }: Props = $props();

	type Phase =
		| { step: 'configure' }
		| { step: 'checking' }
		| { step: 'downloading'; fraction: number }
		| { step: 'translating'; done: number; total: number }
		| { step: 'review'; translations: Map<string, string> }
		| { step: 'creating'; translations: Map<string, string> };

	let phase = $state<Phase>({ step: 'configure' });
	let targetTag = $state('');
	let translateNames = $state(false);
	let error = $state('');
	let session: TranslationSession | null = null;

	onDestroy(() => session?.dispose());

	const sourceTag = $derived(script.language || 'en');
	const sourceLabel = $derived(languageFor(sourceTag)?.label ?? sourceTag);
	// Translating a language into itself is not a choice worth offering.
	const targets = $derived(TRANSLATION_LANGUAGES.filter((l) => l.tag !== sourceTag));

	const segments = $derived(extractSegments(script, { translateCharacterNames: translateNames }));
	const busy = $derived(phase.step !== 'configure' && phase.step !== 'review');

	/**
	 * Sample pairs for review: enough to judge tone, not a full manuscript.
	 * Plain collections are correct here: this runs once per call over a
	 * finished translation map, not as reactive state.
	 */
	function samplePairs(translations: Map<string, string>): Array<[string, string]> {
		const seen: string[] = [];
		const pairs: Array<[string, string]> = [];
		for (const segment of segments) {
			const translated = translations.get(segmentKey(segment));
			if (!translated || seen.includes(segment.text) || translated === segment.text) continue;
			seen.push(segment.text);
			pairs.push([segment.text, translated]);
			if (pairs.length >= 5) break;
		}
		return pairs;
	}

	async function beginTranslation(): Promise<void> {
		if (!targetTag || busy) return;
		error = '';
		phase = { step: 'checking' };
		try {
			const availability: TranslationAvailability = await translationAvailability(
				sourceTag,
				targetTag
			);
			if (availability === 'unsupported') {
				throw new Error(
					'This browser does not include the on-device translator. Chrome or Edge 138 and newer do; the screenplay never leaves this device either way.'
				);
			}
			if (availability === 'unavailable') {
				throw new Error(
					`This browser cannot translate ${sourceLabel} to ${languageFor(targetTag)?.label ?? targetTag} on this device. The screenplay is untouched.`
				);
			}

			if (availability !== 'available') phase = { step: 'downloading', fraction: 0 };
			session?.dispose();
			session = await createTranslationSession(sourceTag, targetTag, (fraction) => {
				if (phase.step === 'downloading') phase = { step: 'downloading', fraction };
			});

			phase = { step: 'translating', done: 0, total: 0 };
			const translations = await translateSegments(session, segments, (done, total) => {
				phase = { step: 'translating', done, total };
			});
			phase = { step: 'review', translations };
		} catch (cause) {
			logInternalError('project-translate', cause);
			error =
				cause instanceof Error && cause.message
					? cause.message
					: 'The screenplay could not be translated. Nothing was changed.';
			phase = { step: 'configure' };
		}
	}

	function translatedTitle(): string {
		const label = languageFor(targetTag)?.label ?? targetTag;
		const suffix = ` (${label})`;
		return `${project.title.slice(0, PROJECT_TITLE_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
	}

	async function createCopy(): Promise<void> {
		if (phase.step !== 'review') return;
		const { translations } = phase;
		phase = { step: 'creating', translations };
		error = '';
		try {
			const translated = await duplicateProjectWithDocument(project.id, translatedTitle(), {
				transformDocument: (source) =>
					applySegments(source, translations, {
						targetLanguage: targetTag,
						targetDirection: directionFor(targetTag),
						translateCharacterNames: translateNames
					})
			});
			await oncreated(translated);
		} catch (cause) {
			logInternalError('project-translate', cause);
			error = storageFailureMessage(
				cause,
				'The translated copy could not be created. The original is untouched.'
			);
			phase = { step: 'review', translations };
		}
	}
</script>

<Dialog
	title="Translate screenplay"
	description="Creates a translated copy on this device. The original is never changed."
	dismissible={!busy}
	{onclose}
>
	<div class="translate" data-phase={phase.step}>
		{#if phase.step === 'configure' || phase.step === 'checking'}
			<div class="translate__row">
				<span class="translate__from">{sourceLabel}</span>
				<span class="translate__arrow" aria-hidden="true">→</span>
				<label class="translate__field">
					<span class="sr-only">Target language</span>
					<select bind:value={targetTag} data-dialog-initial-focus>
						<option value="" disabled>Choose a language</option>
						{#each targets as language (language.tag)}
							<option value={language.tag}>{language.label}</option>
						{/each}
					</select>
				</label>
			</div>

			<label class="translate__names">
				<input type="checkbox" bind:checked={translateNames} />
				<span>
					Also translate character names
					<small>Names usually stay the same across language versions.</small>
				</span>
			</label>

			<p class="translate__meta">
				{segments.length}
				{segments.length === 1 ? 'passage' : 'passages'} to translate, on this device. Scene numbers,
				formatting and the title page stay exactly as they are.
			</p>
		{:else if phase.step === 'downloading'}
			<p class="translate__status" role="status">
				Downloading the {languageFor(targetTag)?.label ?? targetTag} language pack
			</p>
			<div class="translate__bar" aria-hidden="true">
				<span style={`width:${Math.round(phase.fraction * 100)}%`}></span>
			</div>
		{:else if phase.step === 'translating'}
			<p class="translate__status" role="status">
				Translating {phase.total > 0 ? `${phase.done} of ${phase.total} passages` : ''}
			</p>
			<div class="translate__bar" aria-hidden="true">
				<span style={`width:${phase.total > 0 ? Math.round((phase.done / phase.total) * 100) : 4}%`}
				></span>
			</div>
		{:else}
			{@const pairs = samplePairs(phase.translations)}
			<p class="translate__status" role="status">
				Translated {phase.translations.size}
				{phase.translations.size === 1 ? 'passage' : 'passages'}.
			</p>
			{#if pairs.length > 0}
				<ul class="translate__preview">
					{#each pairs as [original, translated], index (original)}
						<li class="motion-rise-sm" style={`--motion-index:${index}`}>
							<span class="translate__original">{original}</span>
							<span class="translate__translated">{translated}</span>
						</li>
					{/each}
				</ul>
			{/if}
			<p class="translate__meta">
				“{translatedTitle()}” will appear in your library next to the original.
			</p>
		{/if}

		{#if error}
			<p class="translate__error" role="alert">{error}</p>
		{/if}
	</div>

	{#snippet footer()}
		{#if phase.step === 'review' || phase.step === 'creating'}
			<Button variant="secondary" onclick={onclose} disabled={phase.step === 'creating'}>
				Discard
			</Button>
			<Button onclick={() => void createCopy()} disabled={phase.step === 'creating'}>
				{phase.step === 'creating' ? 'Creating copy' : 'Create translated copy'}
			</Button>
		{:else}
			<Button variant="secondary" onclick={onclose} disabled={busy}>Cancel</Button>
			<Button
				onclick={() => void beginTranslation()}
				disabled={busy || !targetTag || segments.length === 0}
			>
				{phase.step === 'configure' ? 'Translate' : 'Preparing'}
			</Button>
		{/if}
	{/snippet}
</Dialog>

<style>
	.translate {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-height: 120px;
	}

	.translate__row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.translate__from {
		padding: 0 var(--space-3);
		height: 40px;
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.translate__arrow {
		color: var(--color-text-muted);
	}

	.translate__field {
		flex: 1;
	}

	.translate__field select {
		width: 100%;
		height: 40px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.875rem;
		cursor: pointer;
		transition: border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.translate__field select:hover {
		border-color: var(--color-border-strong);
	}

	.translate__names {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		font-size: 0.875rem;
		color: var(--color-text-primary);
		cursor: pointer;
	}

	.translate__names input {
		margin-top: 3px;
		accent-color: var(--color-accent);
	}

	.translate__names small {
		display: block;
		margin-top: 2px;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.translate__meta {
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-muted);
	}

	.translate__status {
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.translate__bar {
		height: 4px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.translate__bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--color-indigo), var(--color-accent));
		transition: width var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.translate__preview {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-height: 240px;
		overflow-y: auto;
	}

	.translate__preview li {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		font-size: var(--text-xs);
		line-height: 1.5;
	}

	.translate__original {
		color: var(--color-text-muted);
	}

	.translate__translated {
		color: var(--color-text-primary);
	}

	.translate__error {
		font-size: 0.8125rem;
		line-height: 1.5;
		color: var(--color-danger);
	}
</style>
