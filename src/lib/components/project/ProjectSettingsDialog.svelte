<script lang="ts">
	import { untrack } from 'svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		PROJECT_FORMATS,
		PROJECT_STATUSES,
		formatMeta,
		statusMeta,
		relativeTime,
		type ProjectFormat,
		type ProjectStatus
	} from '$lib/project/types';
	import { DRAFTING_STYLE_SAMPLE_LIMIT, DRAFTING_STYLE_SAMPLE_TEXT_LIMIT } from '$lib/screenplay';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import { generateId } from '$lib/util/time';

	interface Props {
		session: EditorSession;
		onclose: () => void;
		ondelete: () => void;
		onhome?: () => void | Promise<void>;
	}

	let { session, onclose, ondelete, onhome }: Props = $props();

	let title = $state(untrack(() => session.project.title));
	let status = $state<ProjectStatus>(untrack(() => session.project.status));
	let format = $state<ProjectFormat>(untrack(() => session.project.format));
	let storyContext = $state(untrack(() => session.document.metadata.drafting.storyContext));
	let styleSamples = $state(
		untrack(() => session.document.metadata.drafting.styleSamples.map((sample) => ({ ...sample })))
	);
	let confirmingDelete = $state(false);

	function saveDraftingSettings(): void {
		session.updateDraftingSettings({
			storyContext: storyContext.trim(),
			styleSamples: styleSamples
				.filter((sample) => sample.label.trim() && sample.fountain.trim())
				.map((sample) => ({
					...sample,
					label: sample.label.trim(),
					fountain: sample.fountain.trim()
				}))
		});
	}

	function save(): void {
		session.updateProjectSettings({ title, status, format });
		saveDraftingSettings();
		onclose();
	}

	async function saveAndGoHome(): Promise<void> {
		session.updateProjectSettings({ title, status, format });
		saveDraftingSettings();
		await onhome?.();
	}

	function addStyleSample(): void {
		if (styleSamples.length >= DRAFTING_STYLE_SAMPLE_LIMIT) return;
		styleSamples = [
			...styleSamples,
			{
				id: generateId(),
				label: `Style sample ${styleSamples.length + 1}`,
				fountain: '',
				approved: false
			}
		];
	}

	function updateStyleSample(id: string, patch: Partial<(typeof styleSamples)[number]>): void {
		styleSamples = styleSamples.map((sample) =>
			sample.id === id ? { ...sample, ...patch } : sample
		);
	}

	function removeStyleSample(id: string): void {
		styleSamples = styleSamples.filter((sample) => sample.id !== id);
	}
</script>

<Dialog
	title="Project settings"
	description="Project details and local data."
	{onclose}
	onhome={onhome ? saveAndGoHome : undefined}
>
	<div class="settings">
		<label class="settings__field">
			<span>Title</span>
			<input type="text" value={title} oninput={(event) => (title = event.currentTarget.value)} />
		</label>

		<div class="settings__row">
			<label class="settings__field">
				<span>Format</span>
				<select
					value={format}
					onchange={(event) => (format = event.currentTarget.value as ProjectFormat)}
				>
					{#each PROJECT_FORMATS as value (value)}
						<option {value}>{formatMeta[value].label}</option>
					{/each}
				</select>
			</label>

			<label class="settings__field">
				<span>Status</span>
				<select
					value={status}
					onchange={(event) => (status = event.currentTarget.value as ProjectStatus)}
				>
					{#each PROJECT_STATUSES as value (value)}
						<option {value}>{statusMeta[value].label}</option>
					{/each}
				</select>
			</label>
		</div>

		{#if formatMeta[format].note}
			<p class="settings__note">{formatMeta[format].note}</p>
		{/if}

		<details class="settings__drafting">
			<summary>Drafting assistance</summary>
			<div class="settings__drafting-body">
				<p class="settings__disclosure">
					Draft Scene uses local generative processing with the selected card, nearby scenes,
					project context, and style samples you approve. Project material is not sent to a remote
					service.
				</p>

				<label class="settings__field">
					<span>Story context</span>
					<textarea
						rows="5"
						maxlength="50000"
						value={storyContext}
						placeholder="Continuity, character history, or story rules that should carry across scenes"
						oninput={(event) => (storyContext = event.currentTarget.value)}></textarea>
				</label>

				<div class="settings__samples">
					<div class="settings__samples-head">
						<div>
							<h3>Style samples</h3>
							<p>Only checked samples are used when preparing a scene.</p>
						</div>
						<Button
							variant="secondary"
							disabled={styleSamples.length >= DRAFTING_STYLE_SAMPLE_LIMIT}
							onclick={addStyleSample}
						>
							Add sample
						</Button>
					</div>

					{#each styleSamples as sample (sample.id)}
						<section class="settings__sample" aria-label={sample.label || 'Style sample'}>
							<div class="settings__sample-head">
								<label class="settings__approval">
									<input
										type="checkbox"
										checked={sample.approved}
										onchange={(event) =>
											updateStyleSample(sample.id, {
												approved: event.currentTarget.checked
											})}
									/>
									<span>Approved for Draft Scene</span>
								</label>
								<button type="button" onclick={() => removeStyleSample(sample.id)}> Remove </button>
							</div>
							<label class="settings__field">
								<span>Sample name</span>
								<input
									type="text"
									maxlength="120"
									value={sample.label}
									oninput={(event) =>
										updateStyleSample(sample.id, { label: event.currentTarget.value })}
								/>
							</label>
							<label class="settings__field">
								<span>Writer-approved Fountain sample</span>
								<textarea
									rows="6"
									maxlength={DRAFTING_STYLE_SAMPLE_TEXT_LIMIT}
									value={sample.fountain}
									placeholder="Paste a short Fountain-formatted sample you own or may use"
									oninput={(event) =>
										updateStyleSample(sample.id, { fountain: event.currentTarget.value })}
								></textarea>
							</label>
						</section>
					{/each}

					{#if styleSamples.length === 0}
						<p class="settings__empty">No style samples added.</p>
					{/if}
				</div>
			</div>
		</details>

		<details class="settings__meta">
			<summary>Project information</summary>
			<dl>
				<div>
					<dt>Pages</dt>
					<dd>{session.project.pageCount}</dd>
				</div>
				<div>
					<dt>Runtime</dt>
					<dd>{session.project.estimatedRuntimeMinutes} min</dd>
				</div>
				<div>
					<dt>Created</dt>
					<dd>{relativeTime(session.project.createdAt)}</dd>
				</div>
				<div>
					<dt>Last opened</dt>
					<dd>{relativeTime(session.project.lastOpenedAt)}</dd>
				</div>
			</dl>
		</details>

		<div class="settings__danger">
			{#if confirmingDelete}
				<p class="settings__danger-text">
					Delete this project and all its local data? This cannot be undone.
				</p>
				<div class="settings__danger-actions">
					<Button variant="danger" onclick={ondelete}>Delete permanently</Button>
					<Button variant="secondary" onclick={() => (confirmingDelete = false)}>Cancel</Button>
				</div>
			{:else}
				<Button variant="danger" onclick={() => (confirmingDelete = true)}>Delete project</Button>
			{/if}
		</div>
	</div>

	{#snippet footer()}
		<Button variant="secondary" onclick={onclose}>Cancel</Button>
		<Button onclick={save}>Save changes</Button>
	{/snippet}
</Dialog>

<style>
	.settings {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.settings__row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
	}

	.settings__field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.settings__field > span {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-secondary);
	}

	.settings__field input,
	.settings__field select,
	.settings__field textarea {
		height: 40px;
		padding: 0 var(--space-3);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-size: 0.875rem;
	}

	.settings__field input:focus-visible,
	.settings__field select:focus-visible,
	.settings__field textarea:focus-visible {
		border-color: var(--color-accent);
	}

	.settings__field textarea {
		height: auto;
		min-height: 96px;
		padding-block: var(--space-2);
		resize: vertical;
		line-height: 1.45;
	}

	.settings__note {
		font-size: 0.75rem;
		color: var(--color-warning);
	}

	.settings__meta,
	.settings__drafting {
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
	}

	.settings__meta summary,
	.settings__drafting summary {
		cursor: pointer;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--color-text-secondary);
	}

	.settings__drafting-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		margin-top: var(--space-3);
	}

	.settings__disclosure,
	.settings__samples-head p,
	.settings__empty {
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--color-text-muted);
	}

	.settings__samples {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.settings__samples-head,
	.settings__sample-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.settings__samples-head h3 {
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-secondary);
	}

	.settings__sample {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
	}

	.settings__approval {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--color-text-secondary);
	}

	.settings__approval input {
		width: 16px;
		height: 16px;
		accent-color: var(--color-accent);
	}

	.settings__sample-head > button {
		min-height: 32px;
		color: var(--color-danger);
		font-size: 0.75rem;
		font-weight: 600;
	}

	.settings__meta dl {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		margin-top: var(--space-3);
	}

	.settings__meta dt {
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.settings__meta dd {
		margin: 2px 0 0;
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.settings__danger {
		padding-top: var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
	}

	.settings__danger-text {
		font-size: 0.8125rem;
		color: var(--color-danger);
		margin-bottom: var(--space-3);
	}

	.settings__danger-actions {
		display: flex;
		gap: var(--space-2);
	}
</style>
