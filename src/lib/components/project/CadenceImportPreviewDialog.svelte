<script lang="ts">
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import type { CadenceArchiveBundle, CadenceProjectPreview } from '$lib/cadence-file';

	interface Props {
		bundle: CadenceArchiveBundle;
		preview: CadenceProjectPreview;
		warnings?: string[];
		canReplace: boolean;
		busy?: boolean;
		error?: string | null;
		onclose: () => void;
		onconfirm: (mode: 'copy' | 'replace') => void;
		onhome?: () => void | Promise<void>;
	}

	let {
		bundle,
		preview,
		warnings = [],
		canReplace,
		busy = false,
		error = null,
		onclose,
		onconfirm,
		onhome
	}: Props = $props();
	let mode = $state<'copy' | 'replace'>('copy');
	let replaceConfirmed = $state(false);

	const modifiedLabel = $derived(
		new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(preview.lastModifiedAt)
		)
	);
	const confirmDisabled = $derived(
		busy || (mode === 'replace' && (!canReplace || !replaceConfirmed))
	);
</script>

<Dialog
	title="Open Cadence project"
	description="Review this screenplay before importing it."
	{onclose}
	onhome={busy ? undefined : onhome}
	dismissible={!busy}
>
	<div class="preview">
		<div class="preview__kind">Cadence working project · .cadence</div>
		<dl class="preview__meta">
			<div>
				<dt>Title</dt>
				<dd>{preview.title}</dd>
			</div>
			<div>
				<dt>Author</dt>
				<dd>{preview.author || 'Not specified'}</dd>
			</div>
			<div>
				<dt>Project type</dt>
				<dd>Screenplay</dd>
			</div>
			<div>
				<dt>Last modified</dt>
				<dd>{modifiedLabel}</dd>
			</div>
			<div>
				<dt>Format version</dt>
				<dd>{preview.formatVersion}</dd>
			</div>
			<div>
				<dt>Scenes</dt>
				<dd>{preview.sceneCount}</dd>
			</div>
			<div>
				<dt>Assets</dt>
				<dd>{preview.assetCount}</dd>
			</div>
			<div>
				<dt>Saved view</dt>
				<dd>{bundle.workspace.writingMode === 'cards' ? 'Scene Cards' : 'Bound Script'}</dd>
			</div>
		</dl>

		{#if warnings.length > 0}
			<div class="preview__warnings" role="status">
				<strong>Workspace adjustments</strong>
				<ul>
					{#each warnings as warning (warning)}<li>{warning}</li>{/each}
				</ul>
			</div>
		{/if}

		<fieldset class="preview__options">
			<legend>Import option</legend>
			<label class:is-selected={mode === 'copy'}>
				<input
					type="radio"
					name="cadence-import-mode"
					value="copy"
					checked={mode === 'copy'}
					onchange={() => {
						mode = 'copy';
						replaceConfirmed = false;
					}}
				/>
				<span
					><strong>Import as Copy</strong><small
						>Create an independent local screenplay. Recommended.</small
					></span
				>
			</label>
			<label class:is-selected={mode === 'replace'} class:is-disabled={!canReplace}>
				<input
					type="radio"
					name="cadence-import-mode"
					value="replace"
					disabled={!canReplace}
					checked={mode === 'replace'}
					onchange={() => (mode = 'replace')}
				/>
				<span
					><strong>Replace Existing</strong><small
						>{canReplace
							? 'Replace the matching local project and its history.'
							: 'No matching local project exists on this device.'}</small
					></span
				>
			</label>
		</fieldset>

		{#if mode === 'replace'}
			<label class="preview__confirm">
				<input type="checkbox" bind:checked={replaceConfirmed} />
				<span>I understand that the matching local project will be replaced.</span>
			</label>
		{/if}

		{#if error}<p class="preview__error" role="alert">{error}</p>{/if}
	</div>

	{#snippet footer()}
		<Button variant="secondary" onclick={onclose} disabled={busy}>Cancel</Button>
		<Button
			variant={mode === 'replace' ? 'danger' : 'primary'}
			disabled={confirmDisabled}
			onclick={() => onconfirm(mode)}
		>
			{busy ? 'Importing' : mode === 'replace' ? 'Replace Project' : 'Import Copy'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.preview {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.preview__kind {
		padding: var(--space-2) var(--space-3);
		border-left: 3px solid var(--color-accent);
		background: color-mix(in srgb, var(--color-accent) 8%, transparent);
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--color-accent-bright);
	}

	.preview__meta {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
	}

	.preview__meta div {
		min-width: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		background: var(--color-surface-1);
	}

	.preview__meta dt,
	.preview__options legend {
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}

	.preview__meta dd {
		margin: 3px 0 0;
		overflow: hidden;
		font-size: 0.8125rem;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-primary);
	}

	.preview__warnings {
		padding: var(--space-3);
		border: 1px solid var(--color-warning);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.preview__warnings ul {
		margin: var(--space-2) 0 0 var(--space-4);
		list-style: disc;
	}

	.preview__options {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		border: 0;
	}

	.preview__options legend {
		grid-column: 1 / -1;
		margin-bottom: var(--space-1);
	}

	.preview__options label {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-border-default);
		cursor: pointer;
	}

	.preview__options label.is-selected {
		border-color: var(--color-accent);
		background: color-mix(in srgb, var(--color-accent) 7%, transparent);
	}

	.preview__options label.is-disabled {
		opacity: 0.48;
		cursor: not-allowed;
	}

	.preview__options input,
	.preview__confirm input {
		accent-color: var(--color-accent);
	}

	.preview__options span {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.preview__options strong {
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.preview__options small,
	.preview__confirm {
		font-size: 0.6875rem;
		line-height: 1.4;
		color: var(--color-text-muted);
	}

	.preview__confirm {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-danger);
	}

	.preview__error {
		font-size: 0.8125rem;
		color: var(--color-danger);
	}

	@media (max-width: 560px) {
		.preview__meta,
		.preview__options {
			grid-template-columns: 1fr;
		}
	}
</style>
