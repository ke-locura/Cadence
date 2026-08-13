<script lang="ts">
	import { page } from '$app/state';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LinkButton from '$lib/components/ui/LinkButton.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { beatsRepo } from '$lib/db';
	import { BEAT_STATUSES, BEAT_STATUS_LABELS, type Beat, type BeatStatus } from '$lib/beats/types';
	import { resolveBeatSceneLink } from '$lib/db/repositories/beats';
	import { deriveScenes, type ScriptDocument } from '$lib/screenplay';
	import { loadWorkspaceData } from '$lib/stores/project-store';
	import { projectOpenRoute } from '$lib/navigation/routes';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';
	import type { Project } from '$lib/project/types';

	/**
	 * The writer's desk.
	 *
	 * Where the material around the screenplay lives: the ideas that have not
	 * become scenes yet, and the ones whose scenes have been cut. It is not
	 * another editor and not a dashboard - the counts along the top are filters,
	 * not a score.
	 *
	 * Every beat is shown with what its scene reference currently means, because
	 * that is the fact a writer needs and the one they cannot work out by
	 * looking. `resolveBeatSceneLink` is the authority; nothing here decides link
	 * state for itself.
	 */

	type LoadState = 'loading' | 'ready' | 'error';
	type Filter = 'all' | 'unlinked' | 'orphaned' | 'archived';

	let status = $state<LoadState>('loading');
	let errorMessage = $state('');
	let project = $state<Project | null>(null);
	let document_ = $state<ScriptDocument | null>(null);
	let beats = $state<Beat[]>([]);
	let archived = $state<Beat[]>([]);
	let filter = $state<Filter>('all');
	let query = $state('');
	let selectedId = $state<string | null>(null);
	let draftTitle = $state('');
	let busy = $state(false);

	const projectId = $derived(page.params.projectId ?? '');

	async function load(id: string): Promise<void> {
		status = 'loading';
		errorMessage = '';
		try {
			const result = await loadWorkspaceData(id);
			if (!result.ok) {
				errorMessage = result.error;
				status = 'error';
				return;
			}
			project = result.project;
			document_ = result.document;
			await refresh(id);
			status = 'ready';
		} catch (error) {
			logInternalError('dashboard-load', error);
			errorMessage = storageFailureMessage(error, 'Your desk could not be opened.');
			status = 'error';
		}
	}

	/** Re-read from the repository. The board never keeps its own copy of truth. */
	async function refresh(id: string): Promise<void> {
		[beats, archived] = await Promise.all([
			beatsRepo.listProjectBeats(id),
			beatsRepo.listArchivedBeats(id)
		]);
	}

	const scenes = $derived(document_ ? deriveScenes(document_) : []);

	/** What each beat's scene reference means right now. */
	function linkOf(beat: Beat) {
		return document_
			? resolveBeatSceneLink(beat, document_)
			: ({ linked: false, orphaned: false } as const);
	}

	function sceneLabel(beat: Beat): string | null {
		const link = linkOf(beat);
		if (!link.linked) return null;
		const scene = scenes.find((candidate) => candidate.id === beat.sceneId);
		return scene ? `Scene ${scene.number} · ${scene.heading}` : null;
	}

	const orphans = $derived(document_ ? beatsRepo.orphanedBeats(beats, document_) : []);
	const unlinked = $derived(beatsRepo.unlinkedBeats(beats));

	const visible = $derived.by(() => {
		const pool =
			filter === 'archived'
				? archived
				: filter === 'orphaned'
					? orphans
					: filter === 'unlinked'
						? unlinked
						: beats;
		const needle = query.trim().toLowerCase();
		if (needle.length === 0) return pool;
		return pool.filter(
			(beat) =>
				beat.title.toLowerCase().includes(needle) ||
				beat.description.toLowerCase().includes(needle) ||
				beat.tags.some((tag) => tag.toLowerCase().includes(needle))
		);
	});

	const selected = $derived([...beats, ...archived].find((beat) => beat.id === selectedId) ?? null);

	async function addBeat(): Promise<void> {
		const title = draftTitle.trim();
		if (title.length === 0 || busy) return;
		busy = true;
		try {
			const beat = await beatsRepo.createBeat({ projectId, title });
			draftTitle = '';
			await refresh(projectId);
			selectedId = beat.id;
		} catch (error) {
			logInternalError('dashboard-load', error);
			errorMessage = storageFailureMessage(error, 'That beat could not be saved.');
		} finally {
			busy = false;
		}
	}

	async function setStatus(beat: Beat, next: BeatStatus): Promise<void> {
		await beatsRepo.updateBeat(beat.id, { status: next });
		await refresh(projectId);
	}

	/** Named `relink` so it does not shadow the per-card `link` reading. */
	async function relink(beat: Beat, sceneId: string): Promise<void> {
		if (sceneId.length === 0) await beatsRepo.unlinkBeatFromScene(beat.id);
		else await beatsRepo.linkBeatToScene(beat.id, sceneId);
		await refresh(projectId);
	}

	async function archive(beat: Beat): Promise<void> {
		await beatsRepo.archiveBeat(beat.id);
		await refresh(projectId);
	}

	async function restore(beat: Beat): Promise<void> {
		await beatsRepo.restoreBeat(beat.id);
		await refresh(projectId);
	}

	$effect(() => {
		const id = projectId;
		if (id) void load(id);
	});
</script>

<svelte:head>
	<title>{project ? `${project.title} · Desk` : 'Desk'} · Cadence</title>
</svelte:head>

<AppShell orb={false}>
	{#snippet sidebar({ close })}
		<Sidebar onNavigate={close} />
	{/snippet}
	{#snippet children({ openMenu })}
		<Topbar title="Writer's desk" onMenu={openMenu} />

		<div class="desk">
			{#if status === 'loading'}
				<p class="desk__note">Gathering what you have been thinking about.</p>
			{:else if status === 'error' || !project}
				<p class="desk__note desk__note--error">{errorMessage}</p>
			{:else}
				<!--
					Counts as filters, not as a score. Each one narrows the board rather
					than reporting on the writer.
				-->
				<nav class="counts" aria-label="Filter beats">
					{#each [['all', 'Beats', beats.length], ['unlinked', 'Not yet written', unlinked.length], ['orphaned', 'Scene removed', orphans.length], ['archived', 'Archived', archived.length]] as [key, label, count] (key)}
						<button
							type="button"
							class="count"
							class:is-active={filter === key}
							aria-pressed={filter === key}
							onclick={() => (filter = key as Filter)}
						>
							<span class="count__value">{count}</span>
							<span class="count__label">{label}</span>
						</button>
					{/each}
				</nav>

				<div class="desk__body">
					<section class="board" aria-label="Beats">
						<div class="board__tools">
							<Input label="Search beats" hideLabel placeholder="Search beats" bind:value={query} />
							<form
								class="board__new"
								onsubmit={(event) => {
									event.preventDefault();
									void addBeat();
								}}
							>
								<Input
									label="New beat"
									hideLabel
									placeholder="A beat needs only a title"
									bind:value={draftTitle}
								/>
								<!-- Button defaults to type="button", so submitting needs saying. -->
								<Button
									type="submit"
									variant="primary"
									disabled={draftTitle.trim().length === 0 || busy}
								>
									Add
								</Button>
							</form>
						</div>

						{#if visible.length === 0}
							<div class="empty">
								<p class="empty__title">
									{beats.length === 0 && archived.length === 0
										? 'Your story starts here.'
										: 'Nothing under this filter.'}
								</p>
								<p class="empty__lead">
									Capture ideas, shape them into beats, and connect them to scenes. A beat needs
									only a title to begin.
								</p>
							</div>
						{:else}
							<ul class="cards">
								{#each visible as beat (beat.id)}
									{@const link = linkOf(beat)}
									{@const scene = sceneLabel(beat)}
									<li>
										<button
											type="button"
											class="card"
											class:is-selected={selectedId === beat.id}
											aria-pressed={selectedId === beat.id}
											onclick={() => (selectedId = beat.id)}
										>
											<span class="card__head">
												<span class="card__title">{beat.title}</span>
												<span class="card__status">{BEAT_STATUS_LABELS[beat.status]}</span>
											</span>
											{#if beat.description}
												<span class="card__body">{beat.description}</span>
											{/if}
											<span class="card__foot">
												{#if link.linked && scene}
													<span class="tag tag--linked">{scene}</span>
												{:else if link.orphaned}
													<!-- Not an error. The scene went; the idea did not. -->
													<span class="tag tag--orphan">Scene removed</span>
												{:else}
													<span class="tag">Not yet written</span>
												{/if}
												{#if beat.archivedAt}<span class="tag">Archived</span>{/if}
											</span>
										</button>
									</li>
								{/each}
							</ul>
						{/if}
					</section>

					<aside class="inspector" aria-label="Beat details">
						{#if !selected}
							<p class="desk__note">Select a beat to see and change its details.</p>
						{:else}
							{@const link = linkOf(selected)}
							<h2 class="inspector__title">{selected.title}</h2>

							{#if link.orphaned}
								<p class="inspector__orphan">
									The scene this beat became has been removed. The idea is still here.
								</p>
							{/if}

							<label class="field">
								<span class="field__label">Status</span>
								<select
									value={selected.status}
									onchange={(event) =>
										void setStatus(selected, event.currentTarget.value as BeatStatus)}
								>
									{#each BEAT_STATUSES as value (value)}
										<option {value}>{BEAT_STATUS_LABELS[value]}</option>
									{/each}
								</select>
							</label>

							<label class="field">
								<span class="field__label">Scene</span>
								<select
									value={selected.sceneId ?? ''}
									onchange={(event) => void relink(selected, event.currentTarget.value)}
								>
									<option value="">Not linked</option>
									{#each scenes as scene (scene.id)}
										<option value={scene.id}>Scene {scene.number} · {scene.heading}</option>
									{/each}
								</select>
							</label>

							<div class="inspector__actions">
								{#if link.linked}
									<LinkButton variant="secondary" size="sm" href={projectOpenRoute(project.id)}>
										Open the scene
									</LinkButton>
								{/if}
								{#if selected.archivedAt}
									<Button variant="secondary" onclick={() => void restore(selected)}>
										Restore
									</Button>
								{:else}
									<Button variant="ghost" onclick={() => void archive(selected)}>Archive</Button>
								{/if}
							</div>

							<dl class="inspector__facts">
								<div>
									<dt>Created</dt>
									<dd>{new Date(selected.createdAt).toLocaleDateString()}</dd>
								</div>
								<div>
									<dt>Updated</dt>
									<dd>{new Date(selected.updatedAt).toLocaleDateString()}</dd>
								</div>
							</dl>
						{/if}
					</aside>
				</div>
			{/if}
		</div>
	{/snippet}
</AppShell>

<style>
	.desk {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		width: 100%;
		max-width: 1180px;
		margin: 0 auto;
		padding: var(--space-6) var(--space-6) var(--space-16);
	}

	.desk__note {
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	.desk__note--error {
		color: var(--color-danger);
	}

	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.count {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-2) var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		text-align: left;
	}

	.count.is-active {
		border-color: var(--color-accent);
	}

	.count__value {
		font-size: var(--text-lg);
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.count__label {
		font-size: var(--text-2xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.desk__body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
	}

	.board__tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}

	.board__new {
		display: flex;
		gap: var(--space-2);
		flex: 1;
		min-width: 260px;
	}

	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
		gap: var(--space-3);
	}

	/*
	 * An index card: squared rather than pill-shaped, with a paper edge down one
	 * side. It should read as something pinned to a wall, not a row in a table.
	 */
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		width: 100%;
		height: 100%;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-left: 3px solid color-mix(in srgb, var(--color-paper) 26%, transparent);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
		text-align: left;
	}

	.card:hover,
	.card.is-selected {
		border-color: var(--color-accent);
	}

	.card__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.card__title {
		font-size: var(--text-base);
		font-weight: var(--weight-medium);
		color: var(--color-text-primary);
	}

	.card__status {
		flex: none;
		font-size: var(--text-2xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.card__body {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.card__foot {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: auto;
	}

	.tag {
		padding: 1px var(--space-2);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		font-size: var(--text-2xs);
		color: var(--color-text-muted);
	}

	.tag--linked {
		color: var(--color-text-secondary);
	}

	/* Quiet, because an orphan is a fact about the story, not a fault. */
	.tag--orphan {
		background: color-mix(in srgb, var(--color-paper) 14%, transparent);
		color: var(--color-text-secondary);
	}

	.empty {
		padding: var(--space-8) 0;
	}

	.empty__title {
		font-size: var(--text-lg);
		color: var(--color-text-primary);
	}

	.empty__lead {
		max-width: 52ch;
		margin-top: var(--space-2);
		font-size: var(--text-sm);
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.inspector {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
	}

	.inspector__title {
		font-size: var(--text-md);
		font-weight: var(--weight-semibold);
		color: var(--color-text-primary);
	}

	.inspector__orphan {
		padding: var(--space-2) var(--space-3);
		border-left: 2px solid var(--color-accent);
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.field__label {
		font-size: var(--text-2xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.field select {
		height: 38px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: var(--text-sm);
	}

	.inspector__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.inspector__facts {
		display: flex;
		gap: var(--space-6);
	}

	.inspector__facts dt {
		font-size: var(--text-2xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.inspector__facts dd {
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	@media (min-width: 960px) {
		.desk__body {
			grid-template-columns: minmax(0, 1fr) 320px;
			align-items: start;
		}
	}
</style>
