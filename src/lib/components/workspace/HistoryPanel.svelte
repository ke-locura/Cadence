<script lang="ts">
	import Camera from '@lucide/svelte/icons/camera';
	import Pencil from '@lucide/svelte/icons/pencil';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { snapshotsRepo, type Snapshot } from '$lib/db';
	import { relativeTime } from '$lib/project/types';
	import {
		getRevisionColorOption,
		namedDraftNameSchema,
		NAMED_DRAFT_NAME_MAX_LENGTH,
		parseOptionalRevisionColor,
		REVISION_COLOR_OPTIONS,
		type RevisionColor
	} from '$lib/screenplay/revision-colors';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';

	interface Props {
		session: EditorSession;
	}

	type PendingAction = 'restore' | 'delete';

	let { session }: Props = $props();

	let snapshots = $state<Snapshot[]>([]);
	let draftName = $state('');
	let draftColor = $state<RevisionColor | null>(null);
	let createError = $state<string | null>(null);
	let loadError = $state<string | null>(null);
	let creating = $state(false);
	let editingId = $state<string | null>(null);
	let editName = $state('');
	let editColor = $state<RevisionColor | null>(null);
	let editError = $state<string | null>(null);
	let workingId = $state<string | null>(null);
	let itemError = $state<{ id: string; message: string } | null>(null);
	let pending = $state<{ id: string; action: PendingAction } | null>(null);
	let refreshKey = $state(0);

	const namedDrafts = $derived(snapshots.filter((snapshot) => snapshot.kind === 'manual'));
	const recoverySnapshots = $derived(snapshots.filter((snapshot) => snapshot.kind === 'auto'));

	$effect(() => {
		const documentId = session.document.id;
		// Re-read whenever an autosave settles (recovery snapshots) or after an action.
		void session.saveStatus;
		void refreshKey;
		let cancelled = false;
		loadError = null;
		snapshotsRepo
			.listSnapshots(documentId)
			.then((list) => {
				if (!cancelled) snapshots = list;
			})
			.catch(() => {
				if (!cancelled) loadError = 'History could not be loaded from local storage.';
			});
		return () => {
			cancelled = true;
		};
	});

	function messageFrom(error: unknown, fallback: string): string {
		return error instanceof Error ? error.message : fallback;
	}

	function submitNamedDraft(event: SubmitEvent): void {
		event.preventDefault();
		void createNamedDraft();
	}

	async function createNamedDraft(): Promise<void> {
		if (creating) return;
		const name = namedDraftNameSchema.safeParse(draftName);
		if (!name.success) {
			createError = name.error.issues[0]?.message ?? 'Name this draft before saving.';
			return;
		}

		creating = true;
		createError = null;
		try {
			await session.createManualSnapshot(name.data, draftColor);
			if (session.saveStatus === 'error') {
				throw new Error(session.saveError ?? 'Save the screenplay before creating a named draft.');
			}
			draftName = '';
			draftColor = null;
			refreshKey += 1;
		} catch (error) {
			createError = messageFrom(error, 'The named draft could not be saved.');
		} finally {
			creating = false;
		}
	}

	function beginEditing(snapshot: Snapshot): void {
		editingId = snapshot.id;
		editName = snapshot.label ?? '';
		editColor = snapshot.revisionColor ?? null;
		editError = null;
		itemError = null;
		pending = null;
	}

	function cancelEditing(): void {
		editingId = null;
		editName = '';
		editColor = null;
		editError = null;
	}

	function submitRename(event: SubmitEvent, id: string): void {
		event.preventDefault();
		void rename(id);
	}

	async function rename(id: string): Promise<void> {
		if (workingId) return;
		const name = namedDraftNameSchema.safeParse(editName);
		if (!name.success) {
			editError = name.error.issues[0]?.message ?? 'Name this draft before saving.';
			return;
		}

		workingId = id;
		editError = null;
		try {
			await snapshotsRepo.renameSnapshot(id, {
				label: name.data,
				revisionColor: editColor
			});
			cancelEditing();
			refreshKey += 1;
		} catch (error) {
			editError = messageFrom(error, 'The named draft could not be updated.');
		} finally {
			workingId = null;
		}
	}

	function requestAction(id: string, action: PendingAction): void {
		pending = { id, action };
		itemError = null;
		if (editingId !== id) cancelEditing();
	}

	async function restore(id: string): Promise<void> {
		if (workingId) return;
		workingId = id;
		itemError = null;
		try {
			const restored = await session.restoreSnapshot(id);
			if (!restored) {
				itemError = { id, message: session.notice ?? 'This history entry could not be restored.' };
				return;
			}
			pending = null;
			refreshKey += 1;
		} catch (error) {
			itemError = { id, message: messageFrom(error, 'This history entry could not be restored.') };
		} finally {
			workingId = null;
		}
	}

	async function remove(id: string): Promise<void> {
		if (workingId) return;
		workingId = id;
		itemError = null;
		try {
			await snapshotsRepo.deleteSnapshot(id);
			if (editingId === id) cancelEditing();
			pending = null;
			refreshKey += 1;
		} catch (error) {
			itemError = { id, message: messageFrom(error, 'This history entry could not be deleted.') };
		} finally {
			workingId = null;
		}
	}
</script>

<div class="history">
	<form class="history__create" onsubmit={submitNamedDraft}>
		<div>
			<h3 class="history__create-title">Save a named draft</h3>
			<p class="history__create-copy">
				Keep a deliberate milestone separate from automatic crash recovery.
			</p>
		</div>

		<label class="history__field">
			<span>Draft name</span>
			<input
				type="text"
				placeholder="First table read"
				maxlength={NAMED_DRAFT_NAME_MAX_LENGTH}
				required
				aria-invalid={createError ? 'true' : undefined}
				aria-describedby={createError ? 'named-draft-error' : undefined}
				value={draftName}
				oninput={(event) => {
					draftName = event.currentTarget.value;
					createError = null;
				}}
			/>
		</label>

		<label class="history__field">
			<span>Revision color <small>Optional</small></span>
			<select
				value={draftColor ?? ''}
				onchange={(event) => {
					draftColor = parseOptionalRevisionColor(event.currentTarget.value);
				}}
			>
				<option value="">No revision color</option>
				{#each REVISION_COLOR_OPTIONS as option (option.value)}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
		</label>

		{#if createError}
			<p id="named-draft-error" class="history__error" role="alert">{createError}</p>
		{/if}

		<button
			type="submit"
			class="history__save"
			disabled={creating || draftName.trim().length === 0}
		>
			<Camera size={15} aria-hidden="true" />
			{creating ? 'Saving' : 'Save named draft'}
		</button>
	</form>

	{#if loadError}<p class="history__error" role="alert">{loadError}</p>{/if}

	<section class="history__group" aria-labelledby="named-drafts-heading">
		<div class="history__group-head">
			<h3 id="named-drafts-heading">Named drafts</h3>
			<span>{namedDrafts.length}</span>
		</div>
		<p class="history__group-copy">
			Milestones you chose to preserve, with optional revision colors.
		</p>

		{#if namedDrafts.length === 0}
			<p class="history__empty">No named drafts yet.</p>
		{:else}
			<ul class="history__list">
				{#each namedDrafts as snapshot (snapshot.id)}
					{@const colorOption = snapshot.revisionColor
						? getRevisionColorOption(snapshot.revisionColor)
						: null}
					<li class="history__item">
						{#if editingId === snapshot.id}
							<form class="history__edit" onsubmit={(event) => submitRename(event, snapshot.id)}>
								<label class="history__field">
									<span>Draft name</span>
									<input
										type="text"
										maxlength={NAMED_DRAFT_NAME_MAX_LENGTH}
										required
										aria-invalid={editError ? 'true' : undefined}
										value={editName}
										oninput={(event) => {
											editName = event.currentTarget.value;
											editError = null;
										}}
									/>
								</label>
								<label class="history__field">
									<span>Revision color <small>Optional</small></span>
									<select
										value={editColor ?? ''}
										onchange={(event) => {
											editColor = parseOptionalRevisionColor(event.currentTarget.value);
										}}
									>
										<option value="">No revision color</option>
										{#each REVISION_COLOR_OPTIONS as option (option.value)}
											<option value={option.value}>{option.label}</option>
										{/each}
									</select>
								</label>
								{#if editError}<p class="history__error" role="alert">{editError}</p>{/if}
								<div class="history__edit-actions">
									<button
										type="submit"
										class="history__btn history__btn--primary"
										disabled={workingId === snapshot.id || editName.trim().length === 0}
									>
										{workingId === snapshot.id ? 'Saving' : 'Save changes'}
									</button>
									<button
										type="button"
										class="history__btn"
										disabled={workingId === snapshot.id}
										onclick={cancelEditing}>Cancel</button
									>
								</div>
							</form>
						{:else}
							<div class="history__row">
								<span class="history__kind" data-kind="manual">Named draft</span>
								<span class="history__title">{snapshot.label ?? 'Unnamed legacy draft'}</span>
							</div>
							{#if colorOption}
								<span class="history__color">
									<span
										class="history__color-dot"
										style:background-color={colorOption.swatch}
										aria-hidden="true"
									></span>
									{colorOption.label} revision
								</span>
							{/if}
							<p class="history__meta">
								{relativeTime(snapshot.createdAt)} · {snapshot.wordCount} words · {snapshot.pageCount}
								pages · rev {snapshot.revision}
							</p>
							{#if pending?.id === snapshot.id}
								<div class="history__confirm">
									<span>
										{pending.action === 'restore'
											? 'Restore this draft? Current changes are saved first.'
											: 'Delete this named draft? This cannot be undone.'}
									</span>
									<div class="history__confirm-actions">
										<button
											type="button"
											class:history__btn--danger={pending.action === 'delete'}
											class="history__btn history__btn--primary"
											disabled={workingId === snapshot.id}
											onclick={() =>
												pending?.action === 'restore' ? restore(snapshot.id) : remove(snapshot.id)}
										>
											{workingId === snapshot.id
												? pending.action === 'restore'
													? 'Restoring'
													: 'Deleting'
												: pending.action === 'restore'
													? 'Restore'
													: 'Delete'}
										</button>
										<button
											type="button"
											class="history__btn"
											disabled={workingId === snapshot.id}
											onclick={() => (pending = null)}>Cancel</button
										>
									</div>
								</div>
							{:else}
								<div class="history__actions">
									<button type="button" onclick={() => beginEditing(snapshot)}>
										<Pencil size={13} aria-hidden="true" /> Edit
									</button>
									<button type="button" onclick={() => requestAction(snapshot.id, 'restore')}>
										<RotateCcw size={13} aria-hidden="true" /> Restore
									</button>
									<button
										type="button"
										class="history__delete"
										onclick={() => requestAction(snapshot.id, 'delete')}
									>
										<Trash2 size={13} aria-hidden="true" /> Delete
									</button>
								</div>
							{/if}
							{#if itemError?.id === snapshot.id}
								<p class="history__error" role="alert">{itemError.message}</p>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="history__group" aria-labelledby="recovery-snapshots-heading">
		<div class="history__group-head">
			<h3 id="recovery-snapshots-heading">Recovery snapshots</h3>
			<span>{recoverySnapshots.length}</span>
		</div>
		<p class="history__group-copy">
			Created automatically while you write. They are not named drafts or production revisions.
		</p>

		{#if recoverySnapshots.length === 0}
			<p class="history__empty">No automatic recovery snapshots yet.</p>
		{:else}
			<ul class="history__list">
				{#each recoverySnapshots as snapshot (snapshot.id)}
					<li class="history__item">
						<div class="history__row">
							<span class="history__kind" data-kind="auto">Recovery</span>
							<span class="history__title">Recovery snapshot</span>
						</div>
						<p class="history__meta">
							{relativeTime(snapshot.createdAt)} · {snapshot.wordCount} words · {snapshot.pageCount}
							pages · rev {snapshot.revision}
						</p>
						{#if pending?.id === snapshot.id}
							<div class="history__confirm">
								<span>
									{pending.action === 'restore'
										? 'Restore this recovery snapshot? Current changes are saved first.'
										: 'Delete this recovery snapshot? This cannot be undone.'}
								</span>
								<div class="history__confirm-actions">
									<button
										type="button"
										class:history__btn--danger={pending.action === 'delete'}
										class="history__btn history__btn--primary"
										disabled={workingId === snapshot.id}
										onclick={() =>
											pending?.action === 'restore' ? restore(snapshot.id) : remove(snapshot.id)}
									>
										{workingId === snapshot.id
											? pending.action === 'restore'
												? 'Restoring'
												: 'Deleting'
											: pending.action === 'restore'
												? 'Restore'
												: 'Delete'}
									</button>
									<button
										type="button"
										class="history__btn"
										disabled={workingId === snapshot.id}
										onclick={() => (pending = null)}>Cancel</button
									>
								</div>
							</div>
						{:else}
							<div class="history__actions">
								<button type="button" onclick={() => requestAction(snapshot.id, 'restore')}>
									<RotateCcw size={13} aria-hidden="true" /> Restore
								</button>
								<button
									type="button"
									class="history__delete"
									onclick={() => requestAction(snapshot.id, 'delete')}
								>
									<Trash2 size={13} aria-hidden="true" /> Delete
								</button>
							</div>
						{/if}
						{#if itemError?.id === snapshot.id}
							<p class="history__error" role="alert">{itemError.message}</p>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<style>
	.history {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-3);
	}

	.history__create {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.history__create-title,
	.history__group-head h3 {
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.history__create-copy,
	.history__group-copy {
		margin-top: 3px;
		font-size: 0.6875rem;
		line-height: 1.45;
		color: var(--color-text-muted);
	}

	.history__field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.history__field > span {
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--color-text-secondary);
	}

	.history__field small {
		font-size: 0.625rem;
		font-weight: 400;
		color: var(--color-text-muted);
	}

	.history__field input,
	.history__field select {
		width: 100%;
		height: 36px;
		padding: 0 var(--space-3);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.history__field input:focus-visible,
	.history__field select:focus-visible {
		border-color: var(--color-accent);
	}

	.history__field input[aria-invalid='true'] {
		border-color: var(--color-danger);
	}

	.history__save {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		height: 34px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-md);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.8125rem;
		font-weight: 600;
	}

	.history__save:hover:not(:disabled) {
		background: var(--color-accent-action-hover);
	}

	.history__save:disabled,
	.history__btn:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.history__group {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.history__group-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.history__group-head > span {
		min-width: 22px;
		padding: 2px 6px;
		border-radius: 999px;
		background: var(--color-surface-3);
		color: var(--color-text-muted);
		font-size: 0.625rem;
		text-align: center;
	}

	.history__empty {
		padding: var(--space-3);
		border: 1px dashed var(--color-border-subtle);
		border-radius: var(--radius-md);
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.history__list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.history__item {
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.history__row,
	.history__color,
	.history__actions,
	.history__actions button {
		display: flex;
		align-items: center;
	}

	.history__row {
		gap: var(--space-2);
	}

	.history__kind {
		flex: 0 0 auto;
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		padding: 2px 6px;
		border-radius: var(--radius-sm);
		background: var(--color-surface-3);
		color: var(--color-text-muted);
	}

	.history__kind[data-kind='manual'] {
		background: color-mix(in srgb, var(--color-accent) 18%, transparent);
		color: var(--color-accent-bright);
	}

	.history__title {
		min-width: 0;
		overflow: hidden;
		font-size: 0.8125rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-primary);
	}

	.history__color {
		align-self: flex-start;
		gap: 6px;
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.history__color-dot {
		width: 9px;
		height: 9px;
		border: 1px solid color-mix(in srgb, #000 35%, transparent);
		border-radius: 50%;
	}

	.history__meta {
		font-size: 0.6875rem;
		line-height: 1.45;
		color: var(--color-text-muted);
	}

	.history__actions {
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.history__actions button {
		gap: 5px;
		background: transparent;
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.history__actions button:hover {
		color: var(--color-accent-bright);
	}

	.history__actions .history__delete:hover {
		color: var(--color-danger);
	}

	.history__edit {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.history__edit-actions,
	.history__confirm-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.history__confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-top: 2px;
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--color-text-secondary);
	}

	.history__btn {
		height: 30px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.6875rem;
	}

	.history__btn--primary {
		border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-default));
		background: color-mix(in srgb, var(--color-accent) 18%, var(--color-surface-2));
	}

	.history__btn--danger {
		border-color: color-mix(in srgb, var(--color-danger) 45%, transparent);
		background: color-mix(in srgb, var(--color-danger) 16%, transparent);
		color: var(--color-danger);
	}

	.history__error {
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--color-danger);
	}
</style>
