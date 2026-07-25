<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import RecentProjects from '$lib/components/dashboard/RecentProjects.svelte';
	import ProjectGrid from '$lib/components/dashboard/ProjectGrid.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import CreateProjectDialog from '$lib/components/project/CreateProjectDialog.svelte';
	import CadenceImportPreviewDialog from '$lib/components/project/CadenceImportPreviewDialog.svelte';
	import { CADENCE_ARCHIVE_LIMITS } from '$lib/cadence-file/constants';
	import type { ReadCadenceArchiveResult } from '$lib/cadence-file';
	import {
		getRecentProjects,
		getMostRecentlyEdited,
		type Project,
		type ProjectFormat
	} from '$lib/data/projects';
	import { listStoredProjects } from '$lib/stores/project-store';
	import { relativeTime, runtimeLabel, type Project as StoredProject } from '$lib/project/types';
	import { runViewTransition } from '$lib/util/view-transitions';
	import { logInternalError } from '$lib/util/logging';

	let search = $state('');
	let showCreate = $state(false);
	let hydrated = $state(false);
	let loadError = $state('');
	let displayProjects = $state<Project[]>([]);
	let cadenceFileInput = $state<HTMLInputElement>();
	let pendingCadence = $state<ReadCadenceArchiveResult | null>(null);
	let cadenceCanReplace = $state(false);
	let cadenceImportBusy = $state(false);
	let cadenceImportError = $state<string | null>(null);
	let projectFileError = $state('');

	const DISPLAY_FORMAT: Record<StoredProject['format'], ProjectFormat> = {
		feature: 'Feature',
		short_film: 'Short Film',
		tv_episode: 'TV Pilot',
		blank: 'Screenplay'
	};

	function toDisplay(project: StoredProject): Project {
		return {
			id: project.id,
			title: project.title,
			format: DISPLAY_FORMAT[project.format],
			status: project.status,
			pageCount: project.pageCount,
			estimatedRuntime: runtimeLabel(project.estimatedRuntimeMinutes),
			lastEdited: relativeTime(project.updatedAt),
			updatedAt: project.updatedAt
		};
	}

	async function hydrateProjects(): Promise<void> {
		hydrated = false;
		loadError = '';
		try {
			const stored = await listStoredProjects();
			displayProjects = stored
				.map(toDisplay)
				.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
		} catch (error) {
			logInternalError('dashboard-load', error);
			loadError = error instanceof Error ? error.message : 'Local projects could not be loaded.';
		} finally {
			hydrated = true;
		}
	}

	onMount(hydrateProjects);

	const recent = $derived(getRecentProjects(displayProjects, 3));
	const mostRecent = $derived(getMostRecentlyEdited(displayProjects));

	const filtered = $derived(
		displayProjects.filter((p) => p.title.toLowerCase().includes(search.trim().toLowerCase()))
	);

	function openProject(project: Project) {
		void runViewTransition(() => goto(resolve('/projects/[projectId]', { projectId: project.id })));
	}

	function createProject() {
		showCreate = true;
	}

	function onProjectCreated(project: StoredProject) {
		void runViewTransition(() => goto(resolve('/projects/[projectId]', { projectId: project.id })));
	}

	async function openCadenceProjectFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		projectFileError = '';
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
			projectFileError =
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
			await runViewTransition(() =>
				goto(resolve('/projects/[projectId]', { projectId: imported.project.id }))
			);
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
	<meta name="description" content="Cadence is a local-first screenplay editor." />
</svelte:head>

<AppShell>
	{#snippet sidebar({ close })}
		<Sidebar active="projects" onNavigate={() => close()} />
	{/snippet}

	{#snippet children({ openMenu })}
		<Topbar
			title="Projects"
			bind:search
			onMenu={openMenu}
			onNewProject={createProject}
			newProjectDisabled={!hydrated}
		/>

		<main class="page">
			<header class="page__header">
				<div class="page__intro">
					<h2 class="page__title">Your projects</h2>
					<p class="page__lead">Continue a screenplay or start a new one.</p>
				</div>
				<div class="page__actions">
					<Button
						variant="secondary"
						size="md"
						onclick={() => cadenceFileInput?.click()}
						disabled={!hydrated}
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
			{#if projectFileError}
				<div class="page__file-error" role="alert">
					<span>{projectFileError}</span>
					<button type="button" onclick={() => (projectFileError = '')}>Dismiss</button>
				</div>
			{/if}

			{#if hydrated}
				<p class="page__summary">
					{displayProjects.length}
					{displayProjects.length === 1 ? 'project' : 'projects'}
					{#if mostRecent}
						<span class="page__summary-dot" aria-hidden="true">·</span>
						Last edited {mostRecent.lastEdited}
					{/if}
				</p>
			{:else}
				<p class="page__summary" role="status">Loading local projects</p>
			{/if}

			<RecentProjects projects={recent} onOpen={openProject} />

			<section class="page__all" aria-labelledby="all-heading">
				<h2 id="all-heading" class="page__section-heading">All projects</h2>
				{#if !hydrated}
					<div class="page__loading" aria-hidden="true"></div>
				{:else if loadError}
					<div class="page__no-results" role="alert">
						<p>{loadError}</p>
						<button type="button" onclick={hydrateProjects}>Retry</button>
					</div>
				{:else if displayProjects.length > 0 && filtered.length === 0}
					<div class="page__no-results" role="status">
						<p>No projects match “{search.trim()}”.</p>
						<button type="button" onclick={() => (search = '')}>Clear search</button>
					</div>
				{:else}
					<ProjectGrid projects={filtered} onOpen={openProject} />
				{/if}
			</section>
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

<style>
	.page {
		flex: 1;
		width: 100%;
		max-width: 1200px;
		margin: 0 auto;
		padding: var(--space-8) var(--space-6) var(--space-16);
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	.page__header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
	}

	.page__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.page__file-error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in srgb, var(--color-danger) 55%, transparent);
		background: color-mix(in srgb, var(--color-danger) 8%, transparent);
		font-size: 0.8125rem;
		color: var(--color-danger);
	}

	.page__file-error button {
		font-weight: 600;
	}

	.page__no-results {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-6);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		color: var(--color-text-secondary);
	}

	.page__no-results button {
		color: var(--color-accent-bright);
		font-weight: 600;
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
		animation: dashboard-loading 1.2s linear infinite;
	}

	@keyframes dashboard-loading {
		to {
			background-position: -200% 0;
		}
	}

	.page__title {
		font-size: 1.75rem;
		font-weight: 600;
		letter-spacing: -0.03em;
	}

	.page__lead {
		margin-top: var(--space-2);
		font-size: 0.9375rem;
		color: var(--color-text-secondary);
	}

	.page__summary {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
		margin-top: calc(-1 * var(--space-3));
	}

	.page__summary-dot {
		margin: 0 6px;
	}

	.page__all {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.page__section-heading {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}
</style>
