<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { projectOpenRoute, projectsRoute } from '$lib/navigation/routes';
	import { EditorSession } from '$lib/stores/editor-store.svelte';
	import { WorkspaceState } from '$lib/stores/workspace-store.svelte';
	import { loadWorkspaceData } from '$lib/stores/project-store';
	import { workspacesRepo } from '$lib/db';
	import { clampWorkspaceRecord, createDefaultWorkspaceRecord } from '$lib/workspace/schema';
	import WorkspaceShell from '$lib/components/workspace/WorkspaceShell.svelte';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import EditorLoadingState from '$lib/components/editor/EditorLoadingState.svelte';
	import CreateProjectDialog from '$lib/components/project/CreateProjectDialog.svelte';
	import type { Project } from '$lib/project/types';

	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let errorMessage = $state('');
	let session = $state<EditorSession>();
	let workspace = $state<WorkspaceState>();
	let showCreate = $state(false);
	let mounted = $state(false);
	async function loadProject(projectId: string | undefined): Promise<void> {
		status = 'loading';
		errorMessage = '';
		if (!projectId || projectId.trim().length === 0) {
			errorMessage = 'No project was specified.';
			status = 'error';
			return;
		}
		try {
			const result = await loadWorkspaceData(projectId);
			if (result.ok) {
				const storedWorkspace = await workspacesRepo.getWorkspace(result.project.id);
				const workspaceRecord = clampWorkspaceRecord(
					storedWorkspace ??
						createDefaultWorkspaceRecord(result.project.id, result.project.writingMode),
					result.document,
					result.project.writingMode
				);
				const loadedSession = new EditorSession(result.project, result.document);
				if (result.recovered) {
					loadedSession.notice = 'Recovered the latest valid local copy of this screenplay.';
				}
				session = loadedSession;
				workspace = new WorkspaceState(workspaceRecord);
				status = 'ready';
			} else {
				errorMessage = result.error;
				status = 'error';
			}
		} catch (error) {
			errorMessage =
				error instanceof Error ? error.message : 'Local project storage could not be opened.';
			status = 'error';
		}
	}

	function onProjectCreated(project: Project): void {
		void goto(projectOpenRoute(project.id));
	}

	onMount(() => {
		mounted = true;
	});

	$effect(() => {
		const projectId = page.params.projectId;
		if (mounted) void loadProject(projectId);
	});
</script>

<svelte:head>
	<title>{session ? `${session.project.title} · Cadence` : 'Editor · Cadence'}</title>
</svelte:head>

{#if status === 'ready' && session && workspace}
	{#key session.project.id}
		<WorkspaceShell {session} {workspace} />
	{/key}
{:else if status === 'error'}
	<div class="editor-error">
		<Wordmark size="lg" decorative />
		<h1 class="editor-error__title">Can't open this project</h1>
		<p class="editor-error__message">{errorMessage}</p>
		<div class="editor-error__actions">
			<a class="editor-error__link" href={projectsRoute()}>Back to Projects</a>
			<button
				type="button"
				class="editor-error__secondary"
				onclick={() => loadProject(page.params.projectId)}>Retry</button
			>
			<button type="button" class="editor-error__secondary" onclick={() => (showCreate = true)}>
				Create New Project
			</button>
		</div>
	</div>
{:else}
	<EditorLoadingState showBack />
{/if}

{#if showCreate}
	<CreateProjectDialog onclose={() => (showCreate = false)} oncreate={onProjectCreated} />
{/if}

<style>
	.editor-error {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		min-height: 70vh;
		padding: var(--space-8);
		text-align: center;
	}

	.editor-error__title {
		font-size: 1.5rem;
		font-weight: 600;
	}

	.editor-error__message {
		font-size: 0.9375rem;
		color: var(--color-text-secondary);
		max-width: 40ch;
	}

	.editor-error__link {
		margin-top: var(--space-2);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-md);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.875rem;
		font-weight: 500;
	}

	.editor-error__actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2);
	}

	.editor-error__secondary {
		padding: var(--space-2) var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.875rem;
	}
</style>
