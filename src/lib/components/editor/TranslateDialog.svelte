<script lang="ts">
	import { onDestroy } from 'svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import type { Project } from '$lib/project/types';
	import type { ScriptDocument } from '$lib/screenplay';
	import { PROJECT_TITLE_MAX_LENGTH } from '$lib/project/types';
	import {
		applySegments,
		claimFor,
		directionFor,
		languageFor,
		OnDeviceTranslationProvider,
		prepareTranslation,
		riskyPassageCount,
		TRANSLATION_LANGUAGES,
		TRANSLATION_MODES,
		TRANSLATION_MODE_META,
		validateTranslation,
		fingerprint,
		type JobProgress,
		type ReviewItem,
		type TranslationJob,
		type TranslationMode,
		type TranslationProvider
	} from '$lib/translate';
	import { duplicateProjectWithDocument } from '$lib/stores/project-store';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	/**
	 * Translate the open screenplay into a new project.
	 *
	 * Three commitments shape this dialog, and each is visible in it rather than
	 * only true in the code.
	 *
	 * The original is never touched. Translation lands in a new project, and the
	 * copy is not created at all unless the structural check passes, so the worst
	 * a bad translation can cost is the copy it arrived in.
	 *
	 * The writer is told where the text goes, before it goes. The privacy line is
	 * read off the provider's own capabilities rather than written here.
	 *
	 * And nothing claims more than the provider can do. A translator that reads
	 * one passage at a time cannot see who is speaking or that a line is
	 * sarcastic; where that is the case the dialog says so, gives the number of
	 * passages likely to be flattened, and offers them for review afterwards
	 * instead of presenting them as finished.
	 */

	interface Props {
		project: Project;
		document: ScriptDocument;
		onclose: () => void;
		/** Called with the freshly created copy; the caller decides where to go. */
		oncreated: (translated: Project) => void | Promise<void>;
	}

	let { project, document: script, onclose, oncreated }: Props = $props();

	type Step = 'configure' | 'running' | 'review' | 'creating';

	let step = $state<Step>('configure');
	let targetTag = $state('');
	let mode = $state<TranslationMode>('natural');
	let translateNames = $state(false);
	let translateTitlePage = $state(false);
	let error = $state('');
	let progress = $state<JobProgress | null>(null);
	let reviewItems = $state<ReviewItem[]>([]);
	let job: TranslationJob | null = null;

	/**
	 * Only the on-device provider ships with Cadence. The abstraction is real -
	 * a contextual provider slots in here and the whole dialog adapts - but no
	 * external backend is registered by default, because registering one would
	 * mean the screenplay could leave the device without the writer choosing it.
	 */
	const provider: TranslationProvider = new OnDeviceTranslationProvider();
	const claim = claimFor(provider);

	onDestroy(() => provider.dispose?.());

	const sourceTag = $derived(script.language || 'en');
	const sourceLabel = $derived(languageFor(sourceTag)?.label ?? sourceTag);
	const targetLabel = $derived(languageFor(targetTag)?.label ?? targetTag);
	const targets = $derived(TRANSLATION_LANGUAGES.filter((language) => language.tag !== sourceTag));

	/** Counted before the run so the choice in front of the writer is informed. */
	const preview = $derived(
		prepareTranslation({
			document: script,
			provider,
			settings: { sourceLanguage: sourceTag, targetLanguage: targetTag || 'fr', mode },
			translateCharacterNames: translateNames,
			translateTitlePage
		})
	);
	const passageCount = $derived(preview.segments.length);
	const riskyCount = $derived(riskyPassageCount(preview.readings, provider));

	const percent = $derived(
		progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
	);
	const busy = $derived(step === 'running' || step === 'creating');

	async function begin(resume = false): Promise<void> {
		if (!targetTag || step === 'creating') return;
		error = '';
		step = 'running';

		const prepared = prepareTranslation({
			document: script,
			provider,
			settings: {
				sourceLanguage: sourceTag,
				targetLanguage: targetTag,
				mode,
				title: project.title
			},
			translateCharacterNames: translateNames,
			translateTitlePage,
			onProgress: (next) => (progress = next),
			checkpoint: resume ? (job?.checkpoint ?? null) : null
		});
		job = prepared.job;

		const finished = await prepared.job.run();
		progress = finished;

		if (finished.phase === 'done') {
			reviewItems = prepared.job.review();
			step = 'review';
			return;
		}
		if (finished.phase === 'paused') return;
		if (finished.phase === 'cancelled') {
			step = 'configure';
			return;
		}
		error = finished.error ?? 'The screenplay could not be translated. Nothing was changed.';
		step = 'configure';
	}

	function translatedTitle(): string {
		const suffix = ` (${targetLabel})`;
		return `${project.title.slice(0, PROJECT_TITLE_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
	}

	/**
	 * Create the copy, but only if the screenplay survived intact.
	 *
	 * The check runs against the source taken before translation. If a block went
	 * missing or the original was mutated in passing, no project is created and
	 * the writer is told which check failed - a half-translated screenplay in the
	 * library would be worse than no translation at all.
	 */
	async function createCopy(): Promise<void> {
		if (!job || step !== 'review') return;
		step = 'creating';
		error = '';

		const translations = job.output;
		const before = fingerprint(script);

		try {
			const candidate = applySegments(script, translations, {
				targetLanguage: targetTag,
				targetDirection: directionFor(targetTag),
				translateCharacterNames: translateNames
			});
			const report = validateTranslation(script, candidate, { sourceFingerprint: before });
			if (!report.ok) {
				throw new Error(
					`${report.issues[0].message} No copy was created and the original is untouched.`
				);
			}

			const translated = await duplicateProjectWithDocument(project.id, translatedTitle(), {
				transformDocument: (source) => ({
					...applySegments(source, translations, {
						targetLanguage: targetTag,
						targetDirection: directionFor(targetTag),
						translateCharacterNames: translateNames
					}),
					metadata: {
						...source.metadata,
						translation: {
							sourceProjectId: project.id,
							sourceLanguage: sourceTag,
							targetLanguage: targetTag,
							providerId: provider.id,
							providerLabel: provider.label,
							onDevice: provider.capabilities.onDevice,
							mode,
							translatedAt: new Date().toISOString(),
							flaggedCount: reviewItems.length
						}
					}
				})
			});
			await oncreated(translated);
		} catch (cause) {
			logInternalError('project-translate', cause);
			error =
				cause instanceof Error && cause.message
					? cause.message
					: storageFailureMessage(cause, 'The translated copy could not be created.');
			step = 'review';
		}
	}
</script>

<Dialog
	title="Translate screenplay"
	description="Creates a new translated project. The original is never changed."
	dismissible={!busy}
	{onclose}
>
	<div class="tr" data-step={step}>
		{#if step === 'configure'}
			<div class="tr__row">
				<span class="tr__from">{sourceLabel}</span>
				<span class="tr__arrow" aria-hidden="true">→</span>
				<label class="tr__field">
					<span class="sr-only">Target language</span>
					<select bind:value={targetTag} data-dialog-initial-focus>
						<option value="" disabled>Choose a language</option>
						{#each targets as language (language.tag)}
							<option value={language.tag}>{language.label}</option>
						{/each}
					</select>
				</label>
			</div>

			<fieldset class="tr__group">
				<legend class="tr__legend">Translation style</legend>
				<div class="tr__modes">
					{#each TRANSLATION_MODES as option (option)}
						<label class="tr__mode" class:tr__mode--on={mode === option}>
							<input type="radio" name="translation-mode" value={option} bind:group={mode} />
							<span class="tr__mode-name">{TRANSLATION_MODE_META[option].label}</span>
							<span class="tr__mode-note">{TRANSLATION_MODE_META[option].description}</span>
						</label>
					{/each}
				</div>
				{#if !provider.capabilities.modes}
					<p class="tr__hint">
						The on-device translator does not distinguish these. The setting is kept for when a
						context-aware provider is configured.
					</p>
				{/if}
			</fieldset>

			<div class="tr__group">
				<span class="tr__legend">Provider</span>
				<p class="tr__provider">{provider.label}: {claim.headline}</p>
				<p class="tr__privacy">{claim.privacy}</p>
				{#if claim.limitation}
					<p class="tr__limit">{claim.limitation}</p>
				{/if}
			</div>

			<label class="tr__check">
				<input type="checkbox" bind:checked={translateNames} />
				<span>
					Also translate character names
					<small>Names usually stay the same across language versions.</small>
				</span>
			</label>

			<label class="tr__check">
				<input type="checkbox" bind:checked={translateTitlePage} />
				<span>
					Also translate title-page wording
					<small>The work's title, the author and contact details are never translated.</small>
				</span>
			</label>

			<p class="tr__meta">
				{passageCount.toLocaleString()}
				{passageCount === 1 ? 'passage' : 'passages'}, across {preview.sceneCount}
				{preview.sceneCount === 1 ? 'scene' : 'scenes'}. Scene numbers and formatting are preserved.
				{#if riskyCount > 0}
					<strong
						>{riskyCount.toLocaleString()} contain idiom, slang, sarcasm or strong language and will be
						flagged for review.</strong
					>
				{/if}
			</p>
		{:else if step === 'running'}
			<p class="tr__status" role="status">
				{progress?.phase === 'preparing'
					? `Preparing the ${targetLabel} translator`
					: progress?.phase === 'paused'
						? 'Paused'
						: 'Translating screenplay'}
			</p>
			<div
				class="tr__bar"
				role="progressbar"
				aria-valuemin="0"
				aria-valuemax="100"
				aria-valuenow={percent}
				aria-label="Translation progress"
			>
				<span style={`width:${Math.max(percent, 3)}%`}></span>
			</div>
			<p class="tr__meta">
				{#if progress && progress.sceneCount > 0 && progress.scene > 0}
					Scene {progress.scene} of {progress.sceneCount} ·
				{/if}
				{(progress?.done ?? 0).toLocaleString()} / {(progress?.total ?? 0).toLocaleString()} passages
			</p>
		{:else}
			<p class="tr__status" role="status">
				Translated {(progress?.total ?? 0).toLocaleString()} passages across {preview.sceneCount}
				scenes.
			</p>

			{#if reviewItems.length > 0}
				<div class="tr__group">
					<span class="tr__legend">Worth a look ({reviewItems.length})</span>
					<p class="tr__hint">
						These carry idiom, slang, sarcasm or strong language. This translator reads one passage
						at a time, so it could not use the surrounding scene to choose.
					</p>
					<ul class="tr__review">
						{#each reviewItems.slice(0, 8) as item (item.key)}
							<li>
								<span class="tr__source">{item.source}</span>
								<span class="tr__target">{item.target}</span>
								<span class="tr__flags">
									{#if item.speaker}{item.speaker} ·
									{/if}{item.reading.flags.join(', ')}
								</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			<p class="tr__meta">
				“{translatedTitle()}” will appear in your library next to the original.
			</p>
		{/if}

		{#if error}
			<p class="tr__error" role="alert">{error}</p>
		{/if}
	</div>

	{#snippet footer()}
		{#if step === 'running'}
			{#if progress?.phase === 'paused'}
				<Button variant="secondary" onclick={onclose}>Close</Button>
				<Button onclick={() => void begin(true)}>Resume</Button>
			{:else}
				<Button variant="secondary" onclick={() => job?.cancel()}>Cancel</Button>
				<Button variant="secondary" onclick={() => job?.pause()}>Pause</Button>
			{/if}
		{:else if step === 'review' || step === 'creating'}
			<Button variant="secondary" onclick={onclose} disabled={step === 'creating'}>Discard</Button>
			<Button onclick={() => void createCopy()} disabled={step === 'creating'}>
				{step === 'creating' ? 'Creating project' : 'Create translated project'}
			</Button>
		{:else}
			<Button variant="secondary" onclick={onclose}>Cancel</Button>
			<Button onclick={() => void begin()} disabled={!targetTag || passageCount === 0}>
				Translate
			</Button>
		{/if}
	{/snippet}
</Dialog>

<style>
	.tr {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-height: 120px;
	}

	.tr__row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.tr__from {
		display: inline-flex;
		align-items: center;
		height: 40px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.tr__arrow {
		color: var(--color-text-muted);
	}

	.tr__field {
		flex: 1;
	}

	.tr__field select {
		width: 100%;
		height: 40px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: var(--text-sm);
		cursor: pointer;
	}

	.tr__group {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		border: 0;
		padding: 0;
		margin: 0;
	}

	.tr__legend {
		font-size: var(--text-2xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		padding: 0;
	}

	.tr__modes {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
		gap: var(--space-2);
	}

	.tr__mode {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		cursor: pointer;
		transition: border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.tr__mode--on {
		border-color: var(--color-accent);
	}

	.tr__mode input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	/* The focus ring has to come back, since the radio itself is hidden. */
	.tr__mode:focus-within {
		outline: 2px solid var(--color-accent);
		outline-offset: 2px;
	}

	.tr__mode-name {
		font-size: var(--text-sm);
		color: var(--color-text-primary);
	}

	.tr__mode-note,
	.tr__hint {
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-muted);
	}

	.tr__provider {
		font-size: var(--text-sm);
		color: var(--color-text-primary);
	}

	.tr__privacy {
		font-size: var(--text-xs);
		color: var(--color-accent-bright);
	}

	.tr__limit {
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-muted);
	}

	.tr__check {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		font-size: var(--text-sm);
		color: var(--color-text-primary);
		cursor: pointer;
	}

	.tr__check input {
		margin-top: 3px;
		accent-color: var(--color-accent);
	}

	.tr__check small {
		display: block;
		margin-top: 2px;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.tr__meta {
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-muted);
	}

	.tr__status {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.tr__bar {
		height: 4px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.tr__bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--color-indigo), var(--color-accent));
		transition: width var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.tr__review {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-height: 240px;
		overflow-y: auto;
	}

	.tr__review li {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		font-size: var(--text-xs);
		line-height: 1.5;
	}

	.tr__source {
		color: var(--color-text-muted);
	}

	.tr__target {
		color: var(--color-text-primary);
	}

	.tr__flags {
		grid-column: 1 / -1;
		font-size: var(--text-2xs);
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.tr__error {
		font-size: var(--text-sm);
		line-height: 1.5;
		color: var(--color-danger);
	}

	@media (prefers-reduced-motion: reduce) {
		.tr__bar span {
			transition: none;
		}
	}
</style>
