<script lang="ts">
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import { documentsRepo, snapshotsRepo } from '$lib/db';
	import { scriptDocumentSchema, type ScriptDocument } from '$lib/screenplay';
	import { diffBranch, mergeScenes, type StoryBranch } from '$lib/story/branches';
	import { formatSceneSeconds } from '$lib/story/pacing';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	/**
	 * Branches: version control for stories.
	 *
	 * The writer with Draft3_alt_FINAL.fdx is doing version control by hand and
	 * losing. This is the same idea with the file names taken away: name the
	 * experiment, keep writing, and decide later which parts of it were right.
	 *
	 * Three guarantees are visible in this file. Creating a branch copies; it
	 * never moves. Merging brings scenes one way and leaves the branch exactly as
	 * it was. And nothing is written to the main draft without a snapshot being
	 * taken first, so even an accepted merge is reversible from History.
	 */

	interface Props {
		story: StoryState;
		session: EditorSession;
		onswitch: (branchId: string | null) => void | Promise<void>;
		ongoto: (sceneId: string) => void;
	}

	let { story, session, onswitch, ongoto }: Props = $props();

	let name = $state('');
	let busy = $state(false);
	let notice = $state<string | null>(null);
	let errorMessage = $state<string | null>(null);
	let comparingId = $state<string | null>(null);
	let selectedScenes = $state<string[]>([]);
	let previewed = $state(false);
	let confirmDeleteId = $state<string | null>(null);

	const branches = $derived(story.branches);
	const activeId = $derived(story.activeBranchId);
	const comparing = $derived(branches.find((branch) => branch.id === comparingId) ?? null);

	/**
	 * The main draft as storage currently holds it.
	 *
	 * Read from the repository rather than from the session, because the session
	 * may be showing a branch. The session flushes before any switch, so this is
	 * always current.
	 */
	let mainDocument = $state<ScriptDocument | null>(null);

	async function loadMain(): Promise<void> {
		if (session.sink === null) {
			mainDocument = session.document;
			return;
		}
		try {
			const stored = await documentsRepo.getDocument(session.project.documentId);
			mainDocument = stored ? scriptDocumentSchema.parse(stored) : null;
		} catch (error) {
			logInternalError('story-load', error);
			errorMessage = storageFailureMessage(error, 'The main draft could not be read.');
		}
	}

	$effect(() => {
		// Re-read whenever the session changes which screenplay it is showing.
		void session.sink;
		void session.document;
		void loadMain();
	});

	const diff = $derived(
		comparing && mainDocument ? diffBranch(mainDocument, comparing.document) : null
	);

	const mergePreview = $derived.by(() => {
		if (!comparing || !mainDocument || selectedScenes.length === 0) return null;
		return mergeScenes(mainDocument, comparing.document, selectedScenes);
	});

	async function create(): Promise<void> {
		const trimmed = name.trim();
		if (trimmed.length === 0 || busy) return;
		busy = true;
		errorMessage = null;
		try {
			// Save first: a branch is a copy of what is on the page right now, and a
			// copy taken from a stale document would silently lose the last minute
			// of writing.
			await session.saveNow();
			const branch = await story.createBranch(trimmed, session.document, session.selection.sceneId);
			if (branch) {
				name = '';
				notice = `Branch "${branch.name}" created from ${session.sourceLabel}.`;
				comparingId = branch.id;
			}
		} finally {
			busy = false;
		}
	}

	async function switchTo(branchId: string | null): Promise<void> {
		if (busy) return;
		busy = true;
		notice = null;
		try {
			await onswitch(branchId);
		} finally {
			busy = false;
		}
	}

	function toggleScene(sceneId: string): void {
		selectedScenes = selectedScenes.includes(sceneId)
			? selectedScenes.filter((id) => id !== sceneId)
			: [...selectedScenes, sceneId];
		previewed = false;
	}

	function selectAllChanged(): void {
		if (!diff) return;
		selectedScenes = diff.changed
			.filter((entry) => entry.kind !== 'removed')
			.map((entry) => entry.sceneId);
		previewed = false;
	}

	/**
	 * Bring the chosen scenes into the main draft.
	 *
	 * A snapshot of main is taken before the write, always. If that snapshot
	 * cannot be saved the merge is abandoned rather than performed unprotected:
	 * an irreversible merge is worse than no merge.
	 */
	async function bringToMain(): Promise<void> {
		if (!comparing || !mergePreview || busy) return;
		busy = true;
		errorMessage = null;
		notice = null;
		try {
			const onMain = session.sink === null;
			const target = onMain ? session.document : mainDocument;
			if (!target) throw new Error('The main draft could not be read.');

			try {
				await snapshotsRepo.createSnapshot({
					document: scriptDocumentSchema.parse(target),
					kind: 'manual',
					label: `Before merge from ${comparing.name}`.slice(0, 60)
				});
			} catch (error) {
				logInternalError('snapshot-save', error);
				errorMessage = 'A recovery snapshot could not be saved, so nothing was merged.';
				return;
			}

			const result = mergeScenes(target, comparing.document, selectedScenes);
			if (onMain) {
				session.applyCanonicalDocument(result.document);
				await session.saveNow();
			} else {
				await documentsRepo.saveDocument(result.document);
				mainDocument = result.document;
			}

			const replaced = result.replaced.length;
			const inserted = result.inserted.length;
			notice = `Merged into the main draft: ${replaced} replaced, ${inserted} added. "${comparing.name}" is unchanged.`;
			selectedScenes = [];
			previewed = false;
		} catch (error) {
			logInternalError('branch-write', error);
			errorMessage = storageFailureMessage(error, 'That merge could not be saved.');
		} finally {
			busy = false;
		}
	}

	async function remove(branch: StoryBranch): Promise<void> {
		busy = true;
		try {
			await story.deleteBranch(branch.id);
			if (comparingId === branch.id) comparingId = null;
			confirmDeleteId = null;
			notice = `Branch "${branch.name}" deleted.`;
		} finally {
			busy = false;
		}
	}

	function changeClass(kind: string): string {
		return `tag tag--${kind}`;
	}
</script>

<div class="branches">
	<div class="branches__grid">
		<section class="rail" aria-label="Branches">
			<h3>Branches</h3>

			<ul class="tree">
				<li>
					<button
						type="button"
						class="tree__item"
						class:is-active={activeId === null}
						onclick={() => void switchTo(null)}
						disabled={busy}
					>
						<span class="tree__name">Main draft</span>
						<span class="tree__meta">{session.sink === null ? 'Editing' : 'Switch'}</span>
					</button>
				</li>
				{#each branches as branch (branch.id)}
					<li>
						<button
							type="button"
							class="tree__item tree__item--child"
							class:is-active={activeId === branch.id}
							onclick={() => void switchTo(branch.id)}
							disabled={busy}
						>
							<GitBranch size={13} aria-hidden="true" />
							<span class="tree__name">{branch.name}</span>
							<span class="tree__meta">
								{activeId === branch.id ? 'Editing' : 'Switch'}
							</span>
						</button>
						<div class="tree__tools">
							<button
								type="button"
								class="mini"
								class:is-active={comparingId === branch.id}
								onclick={() => {
									comparingId = comparingId === branch.id ? null : branch.id;
									selectedScenes = [];
									previewed = false;
								}}
							>
								Compare
							</button>
							{#if confirmDeleteId === branch.id}
								<button type="button" class="mini mini--danger" onclick={() => void remove(branch)}>
									Really delete
								</button>
								<button type="button" class="mini" onclick={() => (confirmDeleteId = null)}>
									Cancel
								</button>
							{:else}
								<button type="button" class="mini" onclick={() => (confirmDeleteId = branch.id)}>
									Delete
								</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>

			<form
				class="new"
				onsubmit={(event) => {
					event.preventDefault();
					void create();
				}}
			>
				<label>
					<span>New branch from {session.sourceLabel}</span>
					<input
						type="text"
						bind:value={name}
						placeholder="Alternate Act II"
						maxlength="120"
						disabled={busy}
					/>
				</label>
				<button type="submit" disabled={name.trim().length === 0 || busy}>Create branch</button>
				{#if session.selection.sceneId}
					{@const scene = story.graph.scene(session.selection.sceneId)}
					{#if scene}
						<p class="new__hint">Will record Scene {scene.number} as the fork point.</p>
					{/if}
				{/if}
			</form>
		</section>

		<section class="compare" aria-label="Branch comparison">
			{#if notice}
				<p class="banner banner--ok" role="status">{notice}</p>
			{/if}
			{#if errorMessage}
				<p class="banner banner--error" role="alert">{errorMessage}</p>
			{/if}

			{#if !comparing || !diff}
				<div class="compare__empty">
					<h3>Compare a branch with the main draft</h3>
					<p>
						Choose Compare beside a branch to see what changed, then bring across only the scenes
						you want. The branch is never altered by a merge.
					</p>
				</div>
			{:else}
				<header class="compare__head">
					<div>
						<h3>Main draft vs. {comparing.name}</h3>
						<p class="compare__stats">
							{diff.baseSceneCount} → {diff.branchSceneCount} scenes ·
							{diff.baseRuntimeMinutes} → {diff.branchRuntimeMinutes} min ·
							{diff.basePages} → {diff.branchPages} pages
						</p>
					</div>
					<div class="compare__counts">
						<span class="tag tag--added">{diff.added.length} added</span>
						<span class="tag tag--modified">{diff.modified.length} changed</span>
						<span class="tag tag--moved">{diff.moved.length} moved</span>
						<span class="tag tag--removed">{diff.removed.length} missing</span>
					</div>
				</header>

				{#if diff.changed.length === 0}
					<p class="compare__same">This branch is identical to the main draft, scene for scene.</p>
				{:else}
					<div class="compare__tools">
						<button type="button" class="mini" onclick={selectAllChanged}>
							Select every changed scene
						</button>
						{#if selectedScenes.length > 0}
							<button
								type="button"
								class="mini"
								onclick={() => {
									selectedScenes = [];
									previewed = false;
								}}
							>
								Clear selection
							</button>
						{/if}
					</div>

					<ul class="diff">
						{#each diff.changed as entry (entry.sceneId)}
							<li class="diff__row">
								<label class="diff__pick">
									<input
										type="checkbox"
										checked={selectedScenes.includes(entry.sceneId)}
										disabled={entry.kind === 'removed'}
										onchange={() => toggleScene(entry.sceneId)}
									/>
									<span class="visually-hidden">
										Bring {entry.heading} into the main draft
									</span>
								</label>
								<div class="diff__body">
									<div class="diff__title">
										<span class={changeClass(entry.kind)}>{entry.kind}</span>
										<button
											type="button"
											class="diff__heading"
											onclick={() => entry.branchNumber !== null && ongoto(entry.sceneId)}
										>
											{entry.branchNumber ?? entry.baseNumber}. {entry.heading}
										</button>
										{#if entry.secondsDelta !== 0}
											<span class="diff__delta">
												{entry.secondsDelta > 0 ? '+' : ''}{formatSceneSeconds(
													Math.abs(entry.secondsDelta)
												)}
											</span>
										{/if}
									</div>
									{#if entry.changes.length > 0}
										<ul class="diff__fields">
											{#each entry.changes as change (change.field)}
												<li>
													<span class="diff__field">{change.label}</span>
													<span class="diff__before">{change.before || 'Nothing'}</span>
													<span class="diff__after">{change.after || 'Nothing'}</span>
												</li>
											{/each}
										</ul>
									{:else if entry.kind === 'added'}
										<p class="diff__note">Only in this branch.</p>
									{:else if entry.kind === 'removed'}
										<p class="diff__note">
											Only in the main draft. Merging never deletes, so this stays where it is.
										</p>
									{/if}
								</div>
							</li>
						{/each}
					</ul>

					{#if selectedScenes.length > 0}
						<div class="merge">
							{#if !previewed}
								<button type="button" class="merge__preview" onclick={() => (previewed = true)}>
									Preview merge of {selectedScenes.length}
									{selectedScenes.length === 1 ? 'scene' : 'scenes'}
								</button>
							{:else if mergePreview}
								<div class="merge__summary">
									<p>
										<strong>{mergePreview.replaced.length}</strong>
										{mergePreview.replaced.length === 1 ? 'scene' : 'scenes'} would be replaced in the
										main draft and <strong>{mergePreview.inserted.length}</strong> inserted. A
										snapshot of the main draft is saved first, and “{comparing.name}” is left
										untouched.
									</p>
									<div class="merge__actions">
										<button
											type="button"
											class="merge__confirm"
											disabled={busy}
											onclick={() => void bringToMain()}
										>
											Bring into the main draft
										</button>
										<button type="button" class="mini" onclick={() => (previewed = false)}>
											Back
										</button>
									</div>
								</div>
							{/if}
						</div>
					{/if}
				{/if}
			{/if}
		</section>
	</div>
</div>

<style>
	.branches {
		padding: var(--space-5);
	}

	.branches__grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
	}

	h3 {
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.rail {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.tree {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.tree__item {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		text-align: left;
		color: var(--color-text-secondary);
	}

	.tree__item--child {
		margin-left: var(--space-4);
	}

	.tree__item.is-active {
		border-color: var(--color-accent);
		color: var(--color-accent-bright);
		box-shadow: var(--glow-accent);
	}

	.tree__name {
		flex: 1;
		font-size: 0.8125rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tree__meta {
		flex: none;
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}

	.tree__tools {
		display: flex;
		gap: var(--space-1);
		margin: var(--space-1) 0 var(--space-2) var(--space-6);
	}

	.mini {
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: transparent;
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.mini:hover,
	.mini.is-active {
		border-color: var(--color-accent);
		color: var(--color-accent-bright);
	}

	.mini--danger:hover {
		border-color: var(--color-danger);
		color: var(--color-danger);
	}

	.new {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
	}

	.new label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.new span {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.new input {
		height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.new button {
		align-self: flex-start;
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.75rem;
	}

	.new button:disabled {
		opacity: 0.45;
	}

	.new__hint {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.banner {
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		font-size: 0.75rem;
		line-height: 1.5;
	}

	.banner--ok {
		border: 1px solid color-mix(in srgb, var(--color-success) 34%, transparent);
		color: var(--color-text-secondary);
	}

	.banner--error {
		border: 1px solid color-mix(in srgb, var(--color-danger) 40%, transparent);
		color: var(--color-danger);
	}

	.compare {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	.compare__empty p {
		max-width: 60ch;
		margin-top: var(--space-2);
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.compare__head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.compare__stats {
		margin-top: 2px;
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
	}

	.compare__counts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.tag {
		padding: 1px var(--space-2);
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-border-subtle);
		font-size: 0.625rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.tag--added {
		border-color: color-mix(in srgb, var(--color-success) 40%, transparent);
		color: var(--color-success);
	}

	.tag--modified {
		border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
		color: var(--color-accent);
	}

	.tag--moved {
		border-color: color-mix(in srgb, var(--color-warning) 40%, transparent);
		color: var(--color-warning);
	}

	.tag--removed {
		border-color: color-mix(in srgb, var(--color-text-muted) 40%, transparent);
	}

	.compare__same,
	.diff__note {
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.compare__tools {
		display: flex;
		gap: var(--space-2);
	}

	.diff {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.diff__row {
		display: flex;
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.diff__pick input {
		width: 15px;
		height: 15px;
		accent-color: var(--color-accent);
	}

	.diff__body {
		min-width: 0;
		flex: 1;
	}

	.diff__title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.diff__heading {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
		background: transparent;
		text-align: left;
	}

	.diff__heading:hover {
		color: var(--color-accent);
	}

	.diff__delta {
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.diff__fields {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}

	.diff__fields li {
		display: grid;
		grid-template-columns: 78px minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--space-2);
		align-items: start;
	}

	.diff__field {
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
		padding-top: 2px;
	}

	.diff__before,
	.diff__after {
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-sm);
		font-size: 0.6875rem;
		line-height: 1.5;
		white-space: pre-wrap;
		max-height: 7.5em;
		overflow: hidden;
	}

	.diff__before {
		background: color-mix(in srgb, var(--color-text-muted) 10%, transparent);
		color: var(--color-text-muted);
	}

	.diff__after {
		background: color-mix(in srgb, var(--color-indigo-core) 22%, transparent);
		color: var(--color-text-secondary);
	}

	.merge {
		padding: var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-lg);
		background: var(--color-surface-2);
	}

	.merge__preview,
	.merge__confirm {
		padding: var(--space-2) var(--space-5);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.8125rem;
		font-weight: 500;
	}

	.merge__confirm:disabled {
		opacity: 0.5;
	}

	.merge__summary p {
		max-width: 68ch;
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.merge__actions {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-3);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (min-width: 1100px) {
		.branches__grid {
			grid-template-columns: 300px minmax(0, 1fr);
		}
	}
</style>
