<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import X from '@lucide/svelte/icons/x';
	import WorkspaceNavigation from './WorkspaceNavigation.svelte';
	import AmbientField from '$lib/components/motion/AmbientField.svelte';
	import WorkspaceTopbar from './WorkspaceTopbar.svelte';
	import WorkspaceStatusBar from './WorkspaceStatusBar.svelte';
	import InspectorPanel from './InspectorPanel.svelte';
	import ShortcutsDialog from './ShortcutsDialog.svelte';
	import CommandPalette from './CommandPalette.svelte';
	import EditorToolbar from '$lib/components/editor/EditorToolbar.svelte';
	import EditorPage from '$lib/components/editor/EditorPage.svelte';
	import SceneCardBoard from '$lib/components/editor/SceneCardBoard.svelte';
	import FindReplace from '$lib/components/editor/FindReplace.svelte';
	import FocusMode from '$lib/components/editor/FocusMode.svelte';
	import ProjectSettingsDialog from '$lib/components/project/ProjectSettingsDialog.svelte';
	import CreateProjectDialog from '$lib/components/project/CreateProjectDialog.svelte';
	import PrintPreviewDialog from '$lib/components/editor/PrintPreviewDialog.svelte';
	import { notesRepo, projectsRepo } from '$lib/db';
	import { projectOpenRoute, projectsRoute } from '$lib/navigation/routes';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';
	import { runViewTransition } from '$lib/util/view-transitions';
	import { matches, shortcut } from '$lib/shortcuts/registry';
	import type { Project } from '$lib/project/types';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
	}

	let { session, workspace }: Props = $props();
	let returningHome = $state(false);
	let drawerPanel = $state<HTMLDivElement>();
	/** Which door is open: the full palette, quick open, or neither. */
	let palette = $state<'commands' | 'entities' | null>(null);
	let navigationTrigger: HTMLElement | null = null;
	let previousFocusMode: boolean | undefined;

	async function saveWorkspaceAndDocument(): Promise<boolean> {
		try {
			if (workspace.writingMode === 'bound') {
				workspace.captureCursor(
					session.selection.elementId,
					session.selection.cursorOffset,
					session.selection.sceneId
				);
			}
			await Promise.all([
				session.saveNow(),
				workspace.persistNow(),
				notesRepo.flushStagedNote(session.project.id)
			]);
			if (session.saveStatus === 'error' || workspace.persistenceError) return false;
			return true;
		} catch (error) {
			logInternalError('note-save', error);
			session.notice = storageFailureMessage(
				error,
				'Project notes could not be saved locally. Retry Save Now.'
			);
			return false;
		}
	}

	/*
	 * Chords come from the registry rather than being spelled out here.
	 *
	 * The previous version tested `(ctrl||meta) && key === 'f'` without excluding
	 * Shift, so Ctrl+Shift+F opened Find and the element-cycling chord had nowhere
	 * to live. `matches` compares every modifier, including the ones a chord does
	 * not want, which is what keeps the two apart.
	 */
	function onKeydown(event: KeyboardEvent): void {
		if (matches(event, shortcut('save').chord)) {
			event.preventDefault();
			void saveWorkspaceAndDocument();
			return;
		}
		if (workspace.writingMode === 'bound' && matches(event, shortcut('find').chord)) {
			event.preventDefault();
			workspace.openFind();
			return;
		}
		if (matches(event, shortcut('focusMode').chord)) {
			event.preventDefault();
			toggleFocusMode();
			return;
		}
		if (matches(event, shortcut('typewriter').chord)) {
			event.preventDefault();
			workspace.toggleTypewriter();
			return;
		}
		if (matches(event, shortcut('outline').chord)) {
			event.preventDefault();
			workspace.toggleOutline();
			return;
		}
		if (matches(event, shortcut('commandPalette').chord)) {
			event.preventDefault();
			palette = palette === 'commands' ? null : 'commands';
			return;
		}
		if (matches(event, shortcut('quickOpen').chord)) {
			event.preventDefault();
			palette = palette === 'entities' ? null : 'entities';
			return;
		}
		if (event.key === 'Escape') {
			if (workspace.navDrawerOpen) closeNavigation();
			else if (workspace.focusMode) toggleFocusMode();
		}
	}

	function toggleFocusMode(): void {
		workspace.toggleFocus();
	}

	function openNavigation(): void {
		navigationTrigger = document.activeElement as HTMLElement | null;
		workspace.openNav();
		queueMicrotask(() => drawerPanel?.querySelector<HTMLElement>('button, a[href]')?.focus());
	}

	function closeNavigation(): void {
		workspace.closeNav();
		queueMicrotask(() => {
			if (navigationTrigger?.isConnected) navigationTrigger.focus();
		});
	}

	function onDrawerKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Tab' || !drawerPanel) return;
		const focusable = Array.from(
			drawerPanel.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
			)
		);
		if (focusable.length === 0) return;
		const first = focusable[0];
		const last = focusable.at(-1);
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}

	async function deleteProject(): Promise<void> {
		try {
			if (!(await saveWorkspaceAndDocument())) {
				session.notice = 'Save your latest local changes before deleting this project.';
				return;
			}
			await notesRepo.cancelPendingNoteWrites(session.project.id);
			await projectsRepo.deleteProject(session.project.id);
			await session.dispose();
			workspace.stopPersistenceWithoutWrite();
			workspace.closeSettings();
			await runViewTransition(() => goto(projectsRoute()));
		} catch (error) {
			logInternalError('project-delete', error);
			session.notice =
				'This project could not be deleted. Your local screenplay is still available.';
		}
	}

	async function onProjectCreated(project: Project): Promise<void> {
		const saved = await saveWorkspaceAndDocument();
		if (!saved) {
			session.notice = 'The new project was created, but save this screenplay before leaving it.';
			return;
		}
		workspace.closeCreate();
		await goto(projectOpenRoute(project.id));
	}

	async function returnToDashboard(): Promise<void> {
		if (returningHome) return;
		returningHome = true;
		try {
			const saved = await saveWorkspaceAndDocument();
			if (!saved) {
				session.notice =
					'Your latest changes could not be saved locally. Retry save before leaving.';
				return;
			}
			await goto(projectsRoute());
		} finally {
			returningHome = false;
		}
	}

	function revealInsertedDraft(sceneId: string, elementId: string | null): void {
		workspace.setActiveScene(sceneId);
		workspace.captureCursor(elementId, 0, sceneId);
		workspace.setWritingMode('bound');
		session.updateWritingMode('bound');
		requestAnimationFrame(() => requestAnimationFrame(() => session.focusEditor()));
	}

	$effect(() => {
		if (!session.notice) return;
		const timer = setTimeout(() => session.dismissNotice(), 4000);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (workspace.writingMode !== 'bound') return;
		workspace.captureCursor(
			session.selection.elementId,
			session.selection.cursorOffset,
			session.selection.sceneId
		);
	});

	$effect(() => {
		if (workspace.persistenceError) session.notice = workspace.persistenceError;
	});

	$effect(() => {
		const focusMode = workspace.focusMode;
		if (previousFocusMode === undefined) {
			previousFocusMode = focusMode;
			return;
		}
		if (focusMode === previousFocusMode) return;
		previousFocusMode = focusMode;
		requestAnimationFrame(() => requestAnimationFrame(() => session.focusEditor()));
	});

	onMount(() => {
		session.startSession();
		void session.refreshSessionTotals();
		const onBeforeUnload = (event: BeforeUnloadEvent) => {
			if (
				session.saveStatus === 'unsaved' ||
				session.saveStatus === 'saving' ||
				session.saveStatus === 'error'
			) {
				event.preventDefault();
				event.returnValue = '';
				void session.saveNow();
			}
		};
		const flushLifecycleState = () => {
			void saveWorkspaceAndDocument();
		};
		const onVisibilityChange = () => {
			if (document.visibilityState === 'hidden') flushLifecycleState();
		};
		window.addEventListener('beforeunload', onBeforeUnload);
		window.addEventListener('pagehide', flushLifecycleState);
		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			window.removeEventListener('beforeunload', onBeforeUnload);
			window.removeEventListener('pagehide', flushLifecycleState);
			document.removeEventListener('visibilitychange', onVisibilityChange);
			void session.endSession();
			void workspace.dispose();
		};
	});
</script>

<svelte:window onkeydown={onKeydown} />

<div
	class="shell"
	class:is-focus={workspace.focusMode}
	class:is-cards={workspace.writingMode === 'cards'}
>
	<!-- The workspace gets the room too, but only the dim variant: the writer has
	     to be able to look at a page here for hours. -->
	<AmbientField variant="panel" />

	{#if !workspace.focusMode && workspace.writingMode === 'bound'}
		<aside class="shell__nav" aria-label="Primary navigation">
			<WorkspaceNavigation {workspace} />
		</aside>
	{/if}

	<div class="shell__main">
		{#if !workspace.focusMode}
			<WorkspaceTopbar
				{session}
				{workspace}
				onhome={returnToDashboard}
				onopennav={openNavigation}
			/>
			<EditorToolbar {session} {workspace} onhome={returnToDashboard} />
			{#if workspace.findOpen && workspace.writingMode === 'bound'}
				<FindReplace {session} onclose={() => workspace.closeFind()} />
			{/if}
		{/if}

		<div class="shell__body">
			{#if workspace.writingMode === 'cards'}
				<SceneCardBoard {session} {workspace} ondraftinserted={revealInsertedDraft} />
			{:else}
				<EditorPage {session} {workspace} zoom={workspace.zoom} />
			{/if}

			{#if workspace.inspectorOpen && !workspace.focusMode && workspace.writingMode === 'bound'}
				<button
					type="button"
					class="shell__inspector-backdrop"
					aria-label="Close inspector"
					onclick={() => workspace.closeInspector()}
				></button>
				<aside class="shell__inspector">
					<InspectorPanel {session} {workspace} />
				</aside>
			{/if}
		</div>

		{#if !workspace.focusMode && workspace.writingMode !== 'cards'}
			<WorkspaceStatusBar {session} {workspace} />
		{/if}
	</div>
</div>

{#if workspace.focusMode}
	<FocusMode onexit={toggleFocusMode} onhome={returnToDashboard} saveStatus={session.saveStatus} />
{/if}

{#if workspace.navDrawerOpen}
	<div class="drawer">
		<button
			type="button"
			class="drawer__backdrop"
			aria-label="Close navigation"
			onclick={closeNavigation}
		></button>
		<div
			bind:this={drawerPanel}
			class="drawer__panel"
			role="dialog"
			aria-modal="true"
			aria-label="Navigation"
			tabindex="-1"
			onkeydown={onDrawerKeydown}
		>
			<div class="drawer__close">
				<button type="button" aria-label="Close navigation" onclick={closeNavigation}>
					<X size={18} aria-hidden="true" />
				</button>
			</div>
			<WorkspaceNavigation {workspace} onnavigate={closeNavigation} onhome={returnToDashboard} />
		</div>
	</div>
{/if}

{#if workspace.settingsOpen}
	<ProjectSettingsDialog
		{session}
		onclose={() => workspace.closeSettings()}
		ondelete={deleteProject}
		onhome={returnToDashboard}
	/>
{/if}

{#if workspace.createOpen}
	<CreateProjectDialog
		onclose={() => workspace.closeCreate()}
		oncreate={(project) => void onProjectCreated(project)}
		onhome={returnToDashboard}
	/>
{/if}

{#if palette}
	<CommandPalette
		entitiesOnly={palette === 'entities'}
		onclose={() => (palette = null)}
		context={{
			session,
			workspace,
			hints: {
				outline: shortcut('outline').display,
				focusMode: shortcut('focusMode').display,
				typewriter: shortcut('typewriter').display,
				find: shortcut('find').display,
				save: shortcut('save').display
			},
			openDialog: (name) => {
				if (name === 'print') workspace.openPreview();
				else if (name === 'settings') workspace.openSettings();
				else workspace.openTranslate();
			}
		}}
	/>
{/if}

{#if workspace.shortcutsOpen}
	<ShortcutsDialog onclose={() => workspace.toggleShortcuts()} onhome={returnToDashboard} />
{/if}

{#if workspace.previewOpen}
	<PrintPreviewDialog
		{session}
		onclose={() => workspace.closePreview()}
		onhome={returnToDashboard}
	/>
{/if}

{#if session.notice}
	<div class="toast" role="status" aria-live="polite">
		<span>{session.notice}</span>
		<button type="button" aria-label="Dismiss" onclick={() => session.dismissNotice()}>
			<X size={14} aria-hidden="true" />
		</button>
	</div>
{/if}

<style>
	.shell {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: 1fr;
		height: 100vh;
		height: 100dvh;
		overflow: hidden;
		background: var(--color-background);
		view-transition-name: cadence-workspace;
		animation: cadence-workspace-enter var(--motion-duration-route) var(--motion-ease-enter);
	}

	.shell__nav {
		display: none;
	}

	.shell__main {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	.shell__body {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		/* One fixed pool of indigo behind the page, on top of the dim ambient
		   field. Fixed height, not a percentage, so a long script does not stretch
		   it into a wash. */
		background: var(--wash-floor) top center / 100% 560px no-repeat;
	}

	.shell__inspector {
		position: fixed;
		top: 0;
		right: 0;
		z-index: 45;
		width: min(360px, 90vw);
		height: 100vh;
		height: 100dvh;
		border-left: 1px solid var(--color-border-default);
		box-shadow: var(--shadow-panel);
		background: var(--color-surface-1);
		overflow: hidden;
		animation: cadence-inspector-enter var(--motion-duration-panel) var(--motion-ease-enter);
	}

	.shell__inspector-backdrop {
		position: fixed;
		inset: 0;
		z-index: 44;
		background: rgb(0 0 0 / 45%);
		border: 0;
		animation: cadence-backdrop-enter var(--motion-duration-standard) var(--motion-ease-enter);
	}

	@media (min-width: 1024px) {
		.shell {
			grid-template-columns: 232px 1fr;
		}

		.shell.is-focus {
			grid-template-columns: 1fr;
		}

		.shell.is-cards {
			grid-template-columns: 1fr;
		}

		.shell__nav {
			position: relative;
			z-index: 1;
			display: block;
			border-right: 1px solid color-mix(in srgb, var(--color-border-subtle) 70%, transparent);
			min-height: 0;
			overflow-y: auto;
		}

		.shell__inspector {
			position: static;
			width: 340px;
			height: auto;
			box-shadow: none;
		}

		.shell__inspector-backdrop {
			display: none;
		}
	}

	.drawer {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: flex;
	}

	.drawer__backdrop {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / 55%);
		border: 0;
		animation: cadence-backdrop-enter var(--motion-duration-standard) var(--motion-ease-enter);
	}

	.drawer__panel {
		position: relative;
		width: min(280px, 82vw);
		height: 100%;
		border-right: 1px solid var(--color-border-default);
		box-shadow: var(--shadow-panel);
		background: var(--color-surface-1);
		animation: cadence-navigation-enter var(--motion-duration-panel) var(--motion-ease-enter);
	}

	.drawer__close {
		position: absolute;
		top: var(--space-3);
		right: var(--space-3);
		z-index: 1;
	}

	.drawer__close button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
	}

	.toast {
		position: fixed;
		bottom: var(--space-6);
		left: 50%;
		transform: translateX(-50%);
		z-index: 80;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4);
		border-radius: var(--radius-md);
		background: var(--color-surface-3);
		border: 1px solid var(--color-border-default);
		box-shadow: var(--shadow-panel);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
		animation: cadence-toast-enter var(--motion-duration-standard) var(--motion-ease-enter);
	}

	@keyframes cadence-workspace-enter {
		from {
			opacity: 0;
			transform: translateY(var(--motion-distance-sm));
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes cadence-inspector-enter {
		from {
			opacity: 0;
			transform: translateX(var(--motion-distance-md));
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	@keyframes cadence-navigation-enter {
		from {
			opacity: 0;
			transform: translateX(calc(-1 * var(--motion-distance-md)));
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	@keyframes cadence-backdrop-enter {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes cadence-toast-enter {
		from {
			opacity: 0;
			transform: translate(-50%, var(--motion-distance-sm));
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	.toast button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
	}
</style>
