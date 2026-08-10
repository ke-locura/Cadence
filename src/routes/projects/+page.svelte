<script lang="ts">
	import { onMount } from 'svelte';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import RecentProjects from '$lib/components/dashboard/RecentProjects.svelte';
	import ProjectGrid from '$lib/components/dashboard/ProjectGrid.svelte';
	import EmptyState from '$lib/components/dashboard/EmptyState.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import CreateProjectDialog from '$lib/components/project/CreateProjectDialog.svelte';
	import CadenceImportPreviewDialog from '$lib/components/project/CadenceImportPreviewDialog.svelte';
	import type { ProjectCardAction } from '$lib/components/dashboard/card-actions';
	import { CADENCE_ARCHIVE_LIMITS } from '$lib/cadence-file/constants';
	import type { ReadCadenceArchiveResult } from '$lib/cadence-file';
	import { goto } from '$app/navigation';
	import { projectOpenRoute } from '$lib/navigation/routes';
	import {
		duplicateProjectWithDocument,
		listStoredProjects,
		renameProject
	} from '$lib/stores/project-store';
	import { projectsRepo } from '$lib/db';
	import {
		filterCounts,
		filterProjects,
		isPinned,
		projectShelf,
		recentProjects,
		searchProjects,
		sortByRecency,
		sortProjects,
		PROJECT_FILTERS,
		PROJECT_FILTER_LABELS,
		PROJECT_SORTS,
		PROJECT_SORT_LABELS,
		PROJECT_TITLE_MAX_LENGTH_HINT,
		type ProjectFilter,
		type ProjectSort
	} from '$lib/project/library';
	import { PROJECT_TITLE_MAX_LENGTH, type Project } from '$lib/project/types';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	type LoadState = 'loading' | 'ready' | 'error';

	let loadState = $state<LoadState>('loading');
	let loadError = $state('');
	let projects = $state<Project[]>([]);
	let search = $state('');
	let sort = $state<ProjectSort>('recent');
	let filter = $state<ProjectFilter>('all');
	let showCreate = $state(false);
	let actionError = $state('');

	let renaming = $state<Project | null>(null);
	let renameDraft = $state('');
	let renameError = $state('');
	let renameBusy = $state(false);

	let deleting = $state<Project | null>(null);
	let deleteBusy = $state(false);
	let deleteError = $state('');

	/**
	 * The project most recently moved to the trash, held so the notice can offer
	 * an immediate undo. Trashing is reversible, so it asks for no confirmation;
	 * the undo is what stands in for one.
	 */
	let lastTrashed = $state<Project | null>(null);

	// Opening a .cadence file lives here until `/import` exists; it is a working
	// capability today and is moved rather than dropped when that route lands.
	let cadenceFileInput = $state<HTMLInputElement>();
	let pendingCadence = $state<ReadCadenceArchiveResult | null>(null);
	let cadenceCanReplace = $state(false);
	let cadenceImportBusy = $state(false);
	let cadenceImportError = $state<string | null>(null);

	async function loadLibrary(): Promise<void> {
		loadState = 'loading';
		loadError = '';
		try {
			projects = sortByRecency(await listStoredProjects());
			loadState = 'ready';
		} catch (error) {
			logInternalError('dashboard-load', error);
			loadError = storageFailureMessage(error, 'Your local projects could not be loaded.');
			loadState = 'error';
		}
	}

	onMount(loadLibrary);

	const query = $derived(search.trim());
	const counts = $derived(filterCounts(projects));
	// Search, then filter, then order: each stage narrows what the next one sees,
	// so the counts on the chips always describe the whole library rather than
	// whatever the current search happens to have left.
	const matches = $derived(
		sortProjects(filterProjects(searchProjects(projects, query), filter), sort)
	);
	const recent = $derived(recentProjects(projects));
	const isSearching = $derived(query.length > 0);
	const isNarrowed = $derived(isSearching || filter !== 'all');

	function resetView(): void {
		search = '';
		filter = 'all';
	}

	function openRename(project: Project): void {
		actionError = '';
		renameError = '';
		renameDraft = project.title;
		renaming = project;
	}

	async function confirmRename(): Promise<void> {
		const target = renaming;
		if (!target || renameBusy) return;
		renameBusy = true;
		renameError = '';
		try {
			await renameProject(target.id, renameDraft);
			renaming = null;
			await loadLibrary();
		} catch (error) {
			logInternalError('dashboard-load', error);
			renameError =
				error instanceof Error ? error.message : 'This project could not be renamed. Try again.';
		} finally {
			renameBusy = false;
		}
	}

	async function duplicate(project: Project): Promise<void> {
		actionError = '';
		try {
			await duplicateProjectWithDocument(project.id);
			await loadLibrary();
		} catch (error) {
			logInternalError('project-duplicate', error);
			actionError = storageFailureMessage(
				error,
				`“${project.title}” could not be duplicated. The original is untouched.`
			);
		}
	}

	async function exportProject(project: Project): Promise<void> {
		actionError = '';
		try {
			const { exportCadenceProject } = await import('$lib/cadence-file');
			const result = await exportCadenceProject(project.id);
			const url = URL.createObjectURL(result.blob);
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = result.fileName;
			anchor.click();
			URL.revokeObjectURL(url);
		} catch (error) {
			logInternalError('project-file-export', error);
			actionError = storageFailureMessage(
				error,
				`“${project.title}” could not be exported. Nothing was changed.`
			);
		}
	}

	function openDelete(project: Project): void {
		actionError = '';
		deleteError = '';
		deleting = project;
	}

	/** Patch one lifecycle axis, then re-read the library so every count agrees. */
	async function runLifecycleAction(
		project: Project,
		failure: string,
		action: () => Promise<void>
	): Promise<void> {
		actionError = '';
		try {
			await action();
			await loadLibrary();
		} catch (error) {
			logInternalError('project-lifecycle', error);
			actionError = storageFailureMessage(error, failure);
		}
	}

	function togglePin(project: Project): void {
		void runLifecycleAction(
			project,
			`“${project.title}” could not be ${isPinned(project) ? 'unpinned' : 'pinned'}.`,
			() => projectsRepo.setProjectPinned(project.id, !isPinned(project))
		);
	}

	function setArchived(project: Project, archived: boolean): void {
		void runLifecycleAction(
			project,
			`“${project.title}” could not be ${archived ? 'archived' : 'unarchived'}.`,
			() => projectsRepo.setProjectArchived(project.id, archived)
		);
	}

	function moveToTrash(project: Project): void {
		lastTrashed = null;
		void runLifecycleAction(
			project,
			`“${project.title}” could not be moved to the trash. Nothing was changed.`,
			async () => {
				await projectsRepo.moveProjectToTrash(project.id);
				lastTrashed = project;
			}
		);
	}

	function restoreFromTrash(project: Project): void {
		if (lastTrashed?.id === project.id) lastTrashed = null;
		void runLifecycleAction(project, `“${project.title}” could not be restored.`, () =>
			projectsRepo.restoreProjectFromTrash(project.id)
		);
	}

	async function confirmDelete(): Promise<void> {
		const target = deleting;
		if (!target || deleteBusy) return;
		deleteBusy = true;
		deleteError = '';
		try {
			await projectsRepo.deleteProject(target.id);
			if (lastTrashed?.id === target.id) lastTrashed = null;
			deleting = null;
			await loadLibrary();
		} catch (error) {
			logInternalError('project-delete', error);
			deleteError = storageFailureMessage(
				error,
				'This project could not be deleted. It is still on this device.'
			);
		} finally {
			deleteBusy = false;
		}
	}

	/**
	 * Only the actions Cadence can actually carry out, and only the ones that
	 * make sense on the project's current shelf. Permanent deletion is offered
	 * solely from the trash: the reversible step always comes first.
	 */
	function actionsFor(project: Project): ProjectCardAction[] {
		switch (projectShelf(project)) {
			case 'trash':
				return [
					{ id: 'restore', label: 'Restore', run: () => restoreFromTrash(project) },
					{
						id: 'delete',
						label: 'Delete permanently',
						destructive: true,
						run: () => openDelete(project)
					}
				];
			case 'archived':
				return [
					{ id: 'unarchive', label: 'Unarchive', run: () => setArchived(project, false) },
					{ id: 'export', label: 'Export .cadence file', run: () => void exportProject(project) },
					{
						id: 'trash',
						label: 'Move to Trash',
						destructive: true,
						run: () => moveToTrash(project)
					}
				];
			default:
				return [
					{
						id: 'pin',
						label: isPinned(project) ? 'Unpin' : 'Pin',
						run: () => togglePin(project)
					},
					{ id: 'rename', label: 'Rename', run: () => openRename(project) },
					{ id: 'duplicate', label: 'Duplicate', run: () => void duplicate(project) },
					{ id: 'export', label: 'Export .cadence file', run: () => void exportProject(project) },
					{ id: 'archive', label: 'Archive', run: () => setArchived(project, true) },
					{
						id: 'trash',
						label: 'Move to Trash',
						destructive: true,
						run: () => moveToTrash(project)
					}
				];
		}
	}

	/** Trashed projects are records, not doors: they open only after a restore. */
	function cardHref(project: Project) {
		return projectShelf(project) === 'trash' ? null : projectOpenRoute(project.id);
	}

	function onProjectCreated(project: Project): void {
		showCreate = false;
		void goto(projectOpenRoute(project.id));
	}

	async function openCadenceProjectFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		actionError = '';
		cadenceImportError = null;
		try {
			if (file.size > CADENCE_ARCHIVE_LIMITS.compressedBytes) {
				throw new Error('This Cadence project file exceeds the 32 MiB safety limit.');
			}
			const { matchingLocalProjectExists, readCadenceArchive } = await import('$lib/cadence-file');
			const result = readCadenceArchive(await file.arrayBuffer());
			cadenceCanReplace = await matchingLocalProjectExists(result.bundle.manifest.projectId);
			pendingCadence = result;
		} catch (error) {
			logInternalError('project-file-import', error);
			actionError =
				error instanceof Error ? error.message : 'This Cadence project file could not be opened.';
		} finally {
			input.value = '';
		}
	}

	function closeCadencePreview(): void {
		if (cadenceImportBusy) return;
		pendingCadence = null;
		cadenceImportError = null;
	}

	async function confirmCadenceImport(mode: 'copy' | 'replace'): Promise<void> {
		if (!pendingCadence || cadenceImportBusy) return;
		cadenceImportBusy = true;
		cadenceImportError = null;
		try {
			const { importCadenceBundle } = await import('$lib/cadence-file');
			const imported = await importCadenceBundle(pendingCadence.bundle, mode);
			pendingCadence = null;
			await goto(projectOpenRoute(imported.project.id));
		} catch (error) {
			logInternalError('project-file-import', error);
			cadenceImportError =
				error instanceof Error ? error.message : 'The project could not be imported.';
		} finally {
			cadenceImportBusy = false;
		}
	}
</script>

<svelte:head>
	<title>Projects · Cadence</title>
	<meta name="description" content="Every Cadence project stored on this device." />
</svelte:head>

<AppShell>
	{#snippet sidebar({ close })}
		<Sidebar onNavigate={() => close()} />
	{/snippet}

	{#snippet children({ openMenu })}
		<Topbar
			title="Projects"
			bind:search
			onMenu={openMenu}
			onNewProject={() => (showCreate = true)}
			newProjectDisabled={loadState === 'loading'}
		/>

		<main class="page">
			<div class="page__layer">
				<header class="page__header">
					<div class="page__intro">
						<p class="eyebrow page__eyebrow">Library</p>
						<h2 class="page__title">Projects</h2>
						<p class="page__lead">A quiet home for every screenplay in your library.</p>
					</div>
					<div class="page__actions">
						<Button
							variant="secondary"
							size="md"
							onclick={() => cadenceFileInput?.click()}
							disabled={loadState === 'loading'}
						>
							Open .cadence
						</Button>
					</div>
				</header>

				<input
					bind:this={cadenceFileInput}
					type="file"
					accept=".cadence,application/x-cadence-project,application/zip"
					hidden
					onchange={openCadenceProjectFile}
				/>

				{#if actionError}
					<div class="page__notice" role="alert">
						<span>{actionError}</span>
						<button type="button" onclick={() => (actionError = '')}>Dismiss</button>
					</div>
				{/if}

				{#if lastTrashed}
					<div class="page__notice motion-rise-sm" role="status">
						<span>“{lastTrashed.title}” moved to Trash.</span>
						<button type="button" onclick={() => restoreFromTrash(lastTrashed!)}>Undo</button>
					</div>
				{/if}

				{#if loadState === 'loading'}
					<p class="page__summary" role="status">Loading your projects</p>
					<div class="page__loading" aria-hidden="true"></div>
				{:else if loadState === 'error'}
					<div class="page__notice" role="alert">
						<span>{loadError}</span>
						<button type="button" onclick={loadLibrary}>Retry</button>
					</div>
				{:else if projects.length === 0}
					<EmptyState
						title="Start your next screenplay."
						copy="Every draft lives here, saved on this device, from the first slugline to the shooting draft."
					>
						{#snippet action()}
							<Button size="md" onclick={() => (showCreate = true)}>New project</Button>
						{/snippet}
					</EmptyState>
				{:else}
					<!-- Describes the working library; the shelves carry their own counts. -->
					<p class="page__summary">
						<span class="page__summary-figure">{counts.all}</span>
						{counts.all === 1 ? 'project' : 'projects'}
					</p>
					{#if !isNarrowed}
						<RecentProjects projects={recent} href={(project) => projectOpenRoute(project.id)} />
					{/if}

					<section class="page__all" aria-labelledby="all-heading">
						<div class="toolbar">
							<h2 id="all-heading" class="toolbar__heading">
								{isNarrowed ? 'Results' : 'All projects'}
							</h2>

							<div class="filters" role="group" aria-label="Filter projects">
								{#each PROJECT_FILTERS as option (option)}
									<button
										type="button"
										class="chip"
										class:is-active={filter === option}
										aria-pressed={filter === option}
										onclick={() => (filter = option)}
									>
										{PROJECT_FILTER_LABELS[option]}
										<span class="chip__count">{counts[option]}</span>
									</button>
								{/each}
							</div>

							<label class="sort">
								<span class="sr-only">Sort projects</span>
								<select bind:value={sort}>
									{#each PROJECT_SORTS as option (option)}
										<option value={option}>{PROJECT_SORT_LABELS[option]}</option>
									{/each}
								</select>
							</label>
						</div>

						{#if matches.length === 0}
							<div class="page__notice" role="status">
								<span>
									{#if isSearching}
										No projects match “{query}”.
									{:else if filter === 'trash'}
										The trash is empty.
									{:else if filter === 'archived'}
										Nothing is archived.
									{:else if filter === 'all'}
										Everything here is archived or in the trash.
									{:else}
										Nothing here is {PROJECT_FILTER_LABELS[filter].toLowerCase()} yet.
									{/if}
								</span>
								<!-- Names what it will actually undo, rather than a generic "Clear". -->
								<button type="button" onclick={resetView}>
									{isSearching ? 'Clear search' : 'Show all'}
								</button>
							</div>
						{:else}
							<ProjectGrid projects={matches} href={cardHref} actions={actionsFor} />
						{/if}
					</section>
				{/if}
			</div>
		</main>
	{/snippet}
</AppShell>

{#if showCreate}
	<CreateProjectDialog onclose={() => (showCreate = false)} oncreate={onProjectCreated} />
{/if}

{#if pendingCadence}
	<CadenceImportPreviewDialog
		bundle={pendingCadence.bundle}
		preview={pendingCadence.preview}
		warnings={pendingCadence.warnings}
		canReplace={cadenceCanReplace}
		busy={cadenceImportBusy}
		error={cadenceImportError}
		onclose={closeCadencePreview}
		onconfirm={(mode) => void confirmCadenceImport(mode)}
	/>
{/if}

{#if renaming}
	<Dialog
		title="Rename project"
		description={PROJECT_TITLE_MAX_LENGTH_HINT}
		dismissible={!renameBusy}
		onclose={() => (renaming = null)}
	>
		<form
			id="rename-project-form"
			class="prompt"
			onsubmit={(event) => {
				event.preventDefault();
				void confirmRename();
			}}
		>
			<label class="prompt__field">
				<span>Title</span>
				<input
					type="text"
					data-dialog-initial-focus
					maxlength={PROJECT_TITLE_MAX_LENGTH}
					aria-invalid={renameError ? 'true' : undefined}
					value={renameDraft}
					oninput={(event) => {
						renameDraft = event.currentTarget.value;
						renameError = '';
					}}
				/>
			</label>
			{#if renameError}<p class="prompt__error" role="alert">{renameError}</p>{/if}
		</form>

		{#snippet footer()}
			<Button variant="secondary" onclick={() => (renaming = null)} disabled={renameBusy}>
				Cancel
			</Button>
			<Button type="submit" form="rename-project-form" disabled={renameBusy}>
				{renameBusy ? 'Renaming' : 'Rename'}
			</Button>
		{/snippet}
	</Dialog>
{/if}

{#if deleting}
	<Dialog
		title="Delete this project?"
		description="This removes the project and its screenplay from this device. It cannot be undone."
		dismissible={!deleteBusy}
		onclose={() => (deleting = null)}
	>
		<p class="prompt__body">“{deleting.title}” will be deleted permanently.</p>
		{#if deleteError}<p class="prompt__error" role="alert">{deleteError}</p>{/if}

		{#snippet footer()}
			<Button variant="secondary" onclick={() => (deleting = null)} disabled={deleteBusy}>
				Keep project
			</Button>
			<Button variant="danger" onclick={() => void confirmDelete()} disabled={deleteBusy}>
				{deleteBusy ? 'Deleting' : 'Delete permanently'}
			</Button>
		{/snippet}
	</Dialog>
{/if}

<style>
	.page {
		position: relative;
		isolation: isolate;
		isolation: isolate;
		flex: 1;
		width: 100%;
		max-width: 1320px;
		margin: 0 auto;
		padding: clamp(var(--space-10), 6vw, var(--space-20))
			clamp(var(--space-5), 4vw, var(--space-12)) var(--space-24);
		display: flex;
		flex-direction: column;
	}

	/* Holds every real control above the decorative canvas, which is the only
	   other child of `.page` and paints beneath this layer. */
	.page__layer {
		position: relative;
		z-index: 1;
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: var(--space-10);
	}

	.page__header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-6);
		margin-bottom: var(--space-4);
	}

	.page__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.page__eyebrow {
		margin-bottom: var(--space-4);
		color: var(--color-accent-bright);
	}

	/* The library gets the same editorial scale as the desk, so moving between
	   the two feels like one room rather than two products. */
	.page__title {
		font-size: clamp(2.5rem, 1.6rem + 4vw, 5rem);
		font-weight: 620;
		line-height: 0.96;
		letter-spacing: var(--tracking-display);
	}

	.page__lead {
		max-width: 40ch;
		margin-top: var(--space-4);
		font-size: var(--text-md);
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	/* The count is a floating readout, not a caption: one large numeral with its
	   noun set small beside it. */
	.page__summary {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin-top: calc(-1 * var(--space-4));
		font-size: 0.625rem;
		font-weight: var(--weight-bold);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.page__summary-figure {
		font-size: var(--text-numeral-sm);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.05em;
		text-transform: none;
		color: var(--color-text-primary);
	}

	.page__notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-5);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.page__notice[role='alert'] {
		border-color: color-mix(in srgb, var(--color-danger) 55%, transparent);
		background: color-mix(in srgb, var(--color-danger) 8%, transparent);
		color: var(--color-danger);
	}

	.page__notice button {
		color: var(--color-accent-bright);
		font-weight: 600;
	}

	.page__notice[role='alert'] button {
		color: inherit;
	}

	.page__loading {
		height: 180px;
		border-radius: var(--radius-lg);
		background: linear-gradient(
			90deg,
			var(--color-surface-1),
			var(--color-surface-2),
			var(--color-surface-1)
		);
		background-size: 200% 100%;
		animation: library-loading 1.2s linear infinite;
	}

	@keyframes library-loading {
		to {
			background-position: -200% 0;
		}
	}

	.page__all {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}

	/* Deliberately tiny against the page title. The contrast between a 5rem
	   headline and a 0.625rem label is the composition doing the work. */
	.toolbar__heading {
		margin-right: auto;
		font-size: 0.625rem;
		font-weight: var(--weight-bold);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 4px;
		border: 1px solid color-mix(in srgb, var(--color-border-subtle) 80%, transparent);
		border-radius: var(--radius-full);
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		height: 34px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		color: var(--color-text-secondary);
		white-space: nowrap;
		transition:
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard),
			transform var(--motion-duration-fast) var(--motion-ease-spring);
	}

	.chip:hover {
		color: var(--color-text-primary);
		background: var(--color-surface-3);
	}

	.chip:active {
		transform: scale(0.96);
	}

	.chip.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 42%, transparent);
		color: var(--color-accent-bright);
		box-shadow: var(--elevation-1), var(--glow-accent), var(--sheen);
	}

	.chip__count {
		font-size: 0.625rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-muted);
	}

	.chip.is-active .chip__count {
		color: var(--color-accent-bright);
	}

	.sort select {
		height: 40px;
		padding: 0 var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		cursor: pointer;
		transition: border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.sort select:hover {
		border-color: var(--color-border-strong);
	}

	.prompt {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.prompt__field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.prompt__field > span {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-secondary);
	}

	.prompt__field input {
		height: 40px;
		padding: 0 var(--space-3);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-size: 0.875rem;
	}

	.prompt__field input:focus-visible {
		border-color: var(--color-accent);
	}

	.prompt__field input[aria-invalid='true'] {
		border-color: var(--color-danger);
	}

	.prompt__body {
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.prompt__error {
		font-size: 0.8125rem;
		color: var(--color-danger);
	}
</style>
