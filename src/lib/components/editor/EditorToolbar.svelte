<script lang="ts">
	import { goto } from '$app/navigation';
	import { projectOpenRoute } from '$lib/navigation/routes';
	import AlignVerticalSpaceAround from '@lucide/svelte/icons/align-vertical-space-around';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import Redo2 from '@lucide/svelte/icons/redo-2';
	import Search from '@lucide/svelte/icons/search';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import Download from '@lucide/svelte/icons/download';
	import Upload from '@lucide/svelte/icons/upload';
	import Keyboard from '@lucide/svelte/icons/keyboard';
	import Eye from '@lucide/svelte/icons/eye';
	import Save from '@lucide/svelte/icons/save';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import FileDown from '@lucide/svelte/icons/file-down';
	import Languages from '@lucide/svelte/icons/languages';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import CadenceImportPreviewDialog from '$lib/components/project/CadenceImportPreviewDialog.svelte';
	import TranslateDialog from './TranslateDialog.svelte';
	import { elementLabel, TOOLBAR_ELEMENT_COMMANDS } from '$lib/screenplay';
	import { CADENCE_ARCHIVE_LIMITS } from '$lib/cadence-file/constants';
	import type { ReadCadenceArchiveResult } from '$lib/cadence-file';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';
	import { duplicateProjectWithDocument } from '$lib/stores/project-store';
	import { notesRepo } from '$lib/db';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';
	import { shortcut } from '$lib/shortcuts/registry';

	/** Guards the browser against reading an implausibly large interchange file. */
	const MAX_INTERCHANGE_FILE_BYTES = 24 * 1024 * 1024;

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
		onhome: () => void | Promise<void>;
	}

	let { session, workspace, onhome }: Props = $props();

	let exportOpen = $state(false);
	let exportEl = $state<HTMLDivElement>();
	let fileTrigger = $state<HTMLButtonElement>();
	let fileMenuEl = $state<HTMLDivElement>();
	let fileMenuPosition = $state({ x: 8, y: 8, above: false, maxHeight: 320 });
	let fountainInput = $state<HTMLInputElement>();
	let fdxInput = $state<HTMLInputElement>();
	let cadenceInput = $state<HTMLInputElement>();
	let exportingPdf = $state(false);
	let exportingCadence = $state(false);
	let duplicating = $state(false);
	let translateOpen = $state(false);
	let pendingCadence = $state<ReadCadenceArchiveResult | null>(null);
	let cadenceCanReplace = $state(false);
	let cadenceImportBusy = $state(false);
	let cadenceImportError = $state<string | null>(null);

	function download(filename: string, contents: string, type: string): void {
		const blob = new Blob([contents], { type });
		downloadBlob(filename, blob);
	}

	function downloadBlob(filename: string, blob: Blob): void {
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = filename;
		anchor.click();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	function positionFileMenu(): void {
		if (!fileTrigger) return;
		const edge = 8;
		const gap = 6;
		const desiredWidth = 260;
		const desiredHeight = 520;
		const rect = fileTrigger.getBoundingClientRect();
		const below = Math.max(0, window.innerHeight - rect.bottom - gap - edge);
		const above = Math.max(0, rect.top - gap - edge);
		const openAbove = below < Math.min(desiredHeight, 320) && above > below;
		const availableHeight = openAbove ? above : below;
		fileMenuPosition = {
			x: Math.max(
				edge,
				Math.min(rect.right - desiredWidth, window.innerWidth - desiredWidth - edge)
			),
			y: openAbove ? rect.top - gap : rect.bottom + gap,
			above: openAbove,
			maxHeight: Math.max(96, Math.min(desiredHeight, availableHeight))
		};
	}

	function toggleFileMenu(): void {
		if (exportOpen) {
			exportOpen = false;
			return;
		}
		positionFileMenu();
		exportOpen = true;
		queueMicrotask(() =>
			fileMenuEl?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
		);
	}

	const safeName = $derived(session.project.title.replace(/[^\w.-]+/g, '_') || 'screenplay');

	async function saveAllNow(): Promise<boolean> {
		try {
			await Promise.all([
				session.saveNow(),
				workspace.persistNow(),
				notesRepo.flushStagedNote(session.project.id)
			]);
			if (session.saveStatus === 'error') {
				session.notice = session.saveError ?? 'Your screenplay could not be saved locally.';
				return false;
			} else if (workspace.persistenceError) {
				session.notice = workspace.persistenceError;
				return false;
			}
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

	function toggleFocusMode(): void {
		workspace.toggleFocus();
	}

	/** Read from the registry so the label cannot drift from the binding. */
	const typewriterChord = shortcut('typewriter').display;

	async function prepareFileExport(): Promise<boolean> {
		await session.saveNow();
		if (session.saveStatus !== 'error') return true;
		session.notice = 'Save your latest changes before exporting.';
		return false;
	}

	async function exportFountain(): Promise<void> {
		try {
			if (!(await prepareFileExport())) return;
			download(`${safeName}.fountain`, session.exportFountain(), 'text/plain');
			session.notice = 'Fountain file exported.';
		} catch (error) {
			logInternalError('fountain-export', error);
			session.notice = error instanceof Error ? error.message : 'Fountain export failed.';
		} finally {
			exportOpen = false;
		}
	}

	async function exportFdx(): Promise<void> {
		try {
			if (!(await prepareFileExport())) return;
			download(`${safeName}.fdx`, await session.exportFdx(), 'application/xml');
			session.notice = 'Final Draft-compatible file exported.';
		} catch (error) {
			logInternalError('fdx-export', error);
			session.notice = error instanceof Error ? error.message : 'Final Draft export failed.';
		} finally {
			exportOpen = false;
		}
	}

	async function exportCadenceProjectFile(): Promise<void> {
		if (exportingCadence || !(await prepareFileExport())) return;
		exportingCadence = true;
		exportOpen = false;
		try {
			await workspace.persistNow();
			if (workspace.persistenceError) throw new Error(workspace.persistenceError);
			const { exportCadenceProject } = await import('$lib/cadence-file');
			const result = await exportCadenceProject(session.project.id);
			downloadBlob(result.fileName, result.blob);
			session.notice = `Editable project saved as ${result.fileName}.`;
		} catch (error) {
			logInternalError('project-file-export', error);
			session.notice =
				error instanceof Error ? error.message : "Cadence couldn't create the project file.";
		} finally {
			exportingCadence = false;
		}
	}

	async function openCadenceProjectFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		exportOpen = false;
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
			session.notice =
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
			if (!(await saveAllNow())) {
				throw new Error('Save your latest changes before opening another project.');
			}
			const replacingCurrent =
				mode === 'replace' && pendingCadence.bundle.manifest.projectId === session.project.id;
			const { importCadenceBundle } = await import('$lib/cadence-file');
			const imported = await importCadenceBundle(pendingCadence.bundle, mode);
			if (replacingCurrent) {
				await session.dispose();
				workspace.stopPersistenceWithoutWrite();
				pendingCadence = null;
				window.location.assign(projectOpenRoute(imported.project.id));
				return;
			}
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

	/**
	 * The dialog reads the screenplay on screen while the copy is built from
	 * the stored one, so everything is saved first and the dialog only opens
	 * once the two are the same document.
	 */
	async function openTranslate(): Promise<void> {
		exportOpen = false;
		if (!(await saveAllNow())) return;
		translateOpen = true;
	}

	async function duplicateProject(): Promise<void> {
		if (duplicating) return;
		duplicating = true;
		exportOpen = false;
		try {
			if (!(await saveAllNow())) throw new Error('Save failed before duplication.');
			const duplicate = await duplicateProjectWithDocument(session.project.id);
			await goto(projectOpenRoute(duplicate.id));
		} catch (error) {
			logInternalError('project-duplicate', error);
			session.notice =
				error instanceof Error ? error.message : 'The project could not be duplicated.';
		} finally {
			duplicating = false;
		}
	}

	async function exportPdf(): Promise<void> {
		if (exportingPdf) return;
		exportOpen = false;
		exportingPdf = true;
		try {
			await session.saveNow();
			if (session.saveStatus === 'error') throw new Error('Save failed before export.');
			const {
				createPdfForDocument,
				DEFAULT_PDF_OPTIONS,
				hasExportableScreenplayContent,
				sanitizePdfFileName
			} = await import('$lib/screenplay/pdf');
			if (!hasExportableScreenplayContent(session.document)) {
				throw new Error('Write something before exporting a PDF.');
			}
			const fileName = sanitizePdfFileName(session.project.title);
			const { blob } = await createPdfForDocument(session.document, {
				...DEFAULT_PDF_OPTIONS,
				fileName
			});
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = fileName;
			anchor.click();
			setTimeout(() => URL.revokeObjectURL(url), 0);
			session.notice = `PDF exported as ${fileName}.`;
		} catch (error) {
			logInternalError('pdf-export', error);
			session.notice =
				error instanceof Error ? error.message : "Cadence couldn't generate the PDF.";
		} finally {
			exportingPdf = false;
		}
	}

	async function onImport(event: Event, kind: 'fountain' | 'fdx'): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			if (file.size > MAX_INTERCHANGE_FILE_BYTES) {
				throw new Error('Interchange files are limited to 24 MiB.');
			}
			const result = await session.importInterchange(kind, await file.text(), file.name);
			if (!result.ok) throw new Error(result.error);
		} catch (error) {
			logInternalError('interchange-import', error);
			session.notice =
				error instanceof Error ? error.message : 'The screenplay file could not be imported.';
		} finally {
			input.value = '';
			exportOpen = false;
		}
	}

	$effect(() => {
		if (!exportOpen) return;
		const onClick = (event: MouseEvent) => {
			if (!exportEl?.contains(event.target as Node)) exportOpen = false;
		};
		const onKeydown = (event: KeyboardEvent) => {
			const items = Array.from(
				fileMenuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
			);
			const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
			if (event.key === 'Escape') {
				event.preventDefault();
				exportOpen = false;
				queueMicrotask(() => fileTrigger?.focus());
				return;
			}
			if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || items.length === 0) {
				return;
			}
			event.preventDefault();
			if (event.key === 'Home') items[0].focus();
			else if (event.key === 'End') items.at(-1)?.focus();
			else if (event.key === 'ArrowDown')
				items[(currentIndex + 1 + items.length) % items.length].focus();
			else items[(currentIndex - 1 + items.length) % items.length].focus();
		};
		document.addEventListener('mousedown', onClick);
		document.addEventListener('keydown', onKeydown);
		window.addEventListener('resize', positionFileMenu);
		window.addEventListener('scroll', positionFileMenu, true);
		return () => {
			document.removeEventListener('mousedown', onClick);
			document.removeEventListener('keydown', onKeydown);
			window.removeEventListener('resize', positionFileMenu);
			window.removeEventListener('scroll', positionFileMenu, true);
		};
	});
</script>

<div class="toolbar" role="toolbar" aria-label="Editor tools">
	<div class="toolbar__group">
		<IconButton label="Save now" onclick={saveAllNow}>
			<Save size={17} aria-hidden="true" />
		</IconButton>
		<IconButton label="Undo" onclick={() => session.undo()}>
			<Undo2 size={18} aria-hidden="true" />
		</IconButton>
		<IconButton label="Redo" onclick={() => session.redo()}>
			<Redo2 size={18} aria-hidden="true" />
		</IconButton>
	</div>

	{#if workspace.writingMode === 'bound'}
		<div class="toolbar__divider" aria-hidden="true"></div>

		<div class="toolbar__elements" role="group" aria-label="Screenplay elements">
			{#each TOOLBAR_ELEMENT_COMMANDS as command (command.type)}
				<button
					type="button"
					class="toolbar__element"
					class:is-active={session.selection.elementType === command.type}
					aria-pressed={session.selection.elementType === command.type}
					title={`${command.label} - ${command.shortcut}`}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => session.applyBlockType(command.type)}
				>
					{command.toolbarLabel}
				</button>
			{/each}
		</div>
		<span class="toolbar__current" aria-live="polite">
			Current: {elementLabel(session.selection.elementType)}
		</span>

		<div class="toolbar__divider" aria-hidden="true"></div>

		<div class="toolbar__group">
			<IconButton label="Find and replace" onclick={() => workspace.toggleFind()}>
				<Search size={17} aria-hidden="true" />
			</IconButton>
		</div>

		<div class="toolbar__divider" aria-hidden="true"></div>

		<div class="toolbar__group" role="group" aria-label="Zoom">
			<IconButton label="Zoom out" onclick={() => workspace.zoomOut()}>
				<ZoomOut size={17} aria-hidden="true" />
			</IconButton>
			<button
				type="button"
				class="toolbar__zoom"
				onclick={() => workspace.resetZoom()}
				aria-label="Reset zoom"
			>
				{workspace.zoomPercent}%
			</button>
			<IconButton label="Zoom in" onclick={() => workspace.zoomIn()}>
				<ZoomIn size={17} aria-hidden="true" />
			</IconButton>
			<IconButton label="Reset zoom" onclick={() => workspace.resetZoom()}>
				<RotateCcw size={16} aria-hidden="true" />
			</IconButton>
		</div>
	{/if}

	<div class="toolbar__spacer"></div>

	<div class="toolbar__group">
		<!--
			Typewriter and focus sit together because a writer reaches for them at the
			same moment, and apart from everything else because neither changes the
			screenplay. The label carries the shortcut so the chord is discoverable
			without opening the reference, and aria-pressed carries the state so it is
			not conveyed by appearance alone.
		-->
		<IconButton
			label={`${workspace.typewriter ? 'Turn off' : 'Turn on'} typewriter mode (${typewriterChord})`}
			aria-pressed={workspace.typewriter}
			onclick={() => workspace.toggleTypewriter()}
		>
			<AlignVerticalSpaceAround size={17} aria-hidden="true" />
		</IconButton>

		<IconButton
			label={workspace.focusMode ? 'Exit focus mode' : 'Enter focus mode'}
			aria-pressed={workspace.focusMode}
			onclick={toggleFocusMode}
		>
			<Maximize2 size={17} aria-hidden="true" />
		</IconButton>

		{#if workspace.writingMode === 'bound'}
			<IconButton label="Keyboard shortcuts" onclick={() => workspace.toggleShortcuts()}>
				<Keyboard size={17} aria-hidden="true" />
			</IconButton>

			<button type="button" class="export__trigger" onclick={() => workspace.openPreview()}>
				<Eye size={16} aria-hidden="true" />
				<span>Preview</span>
			</button>

			<button
				type="button"
				class="export__trigger export__trigger--primary"
				disabled={exportingPdf}
				onclick={exportPdf}
			>
				<FileDown size={16} aria-hidden="true" />
				<span>{exportingPdf ? 'Exporting' : 'Export PDF'}</span>
			</button>
		{/if}

		<div class="export" bind:this={exportEl}>
			<button
				bind:this={fileTrigger}
				type="button"
				class="export__trigger"
				aria-haspopup="menu"
				aria-expanded={exportOpen}
				aria-controls="editor-file-menu"
				onclick={toggleFileMenu}
			>
				<Download size={16} aria-hidden="true" />
				<span>{workspace.writingMode === 'cards' ? 'More' : 'File'}</span>
				<ChevronDown size={14} aria-hidden="true" />
			</button>
			{#if exportOpen}
				<div
					bind:this={fileMenuEl}
					id="editor-file-menu"
					class="export__menu"
					class:export__menu--above={fileMenuPosition.above}
					style={`left:${fileMenuPosition.x}px;top:${fileMenuPosition.y}px;max-height:${fileMenuPosition.maxHeight}px`}
					role="menu"
					aria-label={workspace.writingMode === 'cards' ? 'More' : 'File'}
				>
					<div class="export__heading" role="presentation">Screenplay</div>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => {
							exportOpen = false;
							workspace.openCreate();
						}}
					>
						New Project
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => {
							exportOpen = false;
							workspace.openSettings();
						}}
					>
						Rename Project
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						disabled={duplicating}
						onclick={duplicateProject}
					>
						{duplicating ? 'Duplicating' : 'Duplicate Project'}
					</button>
					<div class="export__sep" aria-hidden="true"></div>
					<div class="export__heading" role="presentation">Open and Save</div>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => {
							void saveAllNow();
							exportOpen = false;
						}}
					>
						<Save size={15} aria-hidden="true" /> Save Now
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						disabled={exportingCadence}
						onclick={exportCadenceProjectFile}
					>
						<Download size={15} aria-hidden="true" />
						{exportingCadence ? 'Saving Project File' : 'Save Project File (.cadence)'}
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => cadenceInput?.click()}
					>
						<Upload size={15} aria-hidden="true" /> Open Project File (.cadence)
					</button>
					<div class="export__sep" aria-hidden="true"></div>
					<div class="export__heading" role="presentation">Interchange</div>
					<button type="button" role="menuitem" class="export__item" onclick={exportFountain}>
						<Download size={15} aria-hidden="true" /> Export Fountain
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => fountainInput?.click()}
					>
						<Upload size={15} aria-hidden="true" /> Import Fountain
					</button>
					<button type="button" role="menuitem" class="export__item" onclick={exportFdx}>
						<Download size={15} aria-hidden="true" /> Export Final Draft (.fdx)
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => fdxInput?.click()}
					>
						<Upload size={15} aria-hidden="true" /> Import Final Draft (.fdx)
					</button>
					<div class="export__sep" aria-hidden="true"></div>
					<div class="export__heading" role="presentation">Language</div>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => void openTranslate()}
					>
						<Languages size={15} aria-hidden="true" /> Translate Screenplay
					</button>
					<div class="export__sep" aria-hidden="true"></div>
					<div class="export__heading" role="presentation">Delivery</div>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						disabled={exportingPdf}
						onclick={exportPdf}
					>
						<FileDown size={15} aria-hidden="true" />
						{exportingPdf ? 'Exporting' : 'Export PDF'}
					</button>
					<button
						type="button"
						role="menuitem"
						class="export__item"
						onclick={() => {
							exportOpen = false;
							workspace.openPreview();
						}}
					>
						<Eye size={15} aria-hidden="true" /> Print Preview
					</button>
					<div class="export__sep" aria-hidden="true"></div>
					<button
						type="button"
						role="menuitem"
						class="export__item export__item--danger"
						onclick={() => {
							exportOpen = false;
							workspace.openSettings();
						}}
					>
						Delete Project
					</button>
				</div>
			{/if}
		</div>

		{#if workspace.writingMode === 'bound'}
			<IconButton
				label="Toggle inspector"
				aria-pressed={workspace.inspectorOpen}
				onclick={() => workspace.toggleInspector()}
			>
				<PanelRight size={17} aria-hidden="true" />
			</IconButton>
		{/if}
	</div>

	<input
		bind:this={fountainInput}
		type="file"
		accept=".fountain,.txt,text/plain"
		hidden
		onchange={(event) => onImport(event, 'fountain')}
	/>
	<input
		bind:this={fdxInput}
		type="file"
		accept=".fdx,application/xml,text/xml"
		hidden
		onchange={(event) => onImport(event, 'fdx')}
	/>
	<input
		bind:this={cadenceInput}
		type="file"
		accept=".cadence,application/x-cadence-project,application/zip"
		hidden
		onchange={openCadenceProjectFile}
	/>
</div>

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
		{onhome}
	/>
{/if}

{#if translateOpen}
	<TranslateDialog
		project={session.project}
		document={session.document}
		onclose={() => (translateOpen = false)}
		oncreated={async (translated) => {
			translateOpen = false;
			await goto(projectOpenRoute(translated.id));
		}}
	/>
{/if}

<style>
	.toolbar {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
		background: var(--color-surface-1);
		overflow-x: auto;
	}

	.toolbar__group {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.toolbar__divider {
		width: 1px;
		height: 22px;
		background: var(--color-border-subtle);
		margin: 0 var(--space-1);
	}

	.toolbar__spacer {
		flex: 1;
		min-width: var(--space-2);
	}

	.toolbar__elements {
		display: flex;
		align-items: center;
		gap: 1px;
		padding: 2px;
		border: 1px solid var(--color-border-subtle);
		border-radius: 3px;
		background: var(--color-surface-2);
	}

	.toolbar__element {
		height: 28px;
		padding: 0 9px;
		border-radius: 2px;
		font-size: 0.6875rem;
		font-weight: 600;
		white-space: nowrap;
		color: var(--color-text-secondary);
		background: transparent;
	}

	.toolbar__element:hover,
	.toolbar__element:focus-visible {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.toolbar__element.is-active {
		background: var(--color-accent-action);
		color: #fff;
	}

	.toolbar__current {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.toolbar__zoom {
		min-width: 48px;
		height: 30px;
		padding: 0 var(--space-2);
		border-radius: var(--radius-sm);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
		background: transparent;
	}

	.toolbar__zoom:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.export {
		position: relative;
	}

	/*
	 * The Export PDF and Preview buttons.
	 *
	 * The label was set at 0.8125rem, a hand written size roughly a pixel larger
	 * than the interface text around it, inside a fixed 34px box with an icon and
	 * padding already claiming most of the width. At narrower toolbar widths the
	 * words ran out of room. `--text-xs` is the scale step this text belongs on, and
	 * `nowrap` is what stops the label breaking onto a second line inside a control
	 * whose height cannot grow to hold it.
	 *
	 * The wrapping Export PDF label is the exact bug `design-system.test.ts` was
	 * written for, and it is still here because these two are hand rolled `<button>`
	 * elements rather than the system's own control. The proper repair is to build
	 * them from `Button` or the `cds-control` classes, which own the height, the
	 * label size and the nowrap together. That is a larger change than this one and
	 * is noted rather than done.
	 */
	.export__trigger {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		height: 34px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border-default);
		background: var(--color-surface-2);
		font-size: var(--text-xs);
		white-space: nowrap;
		color: var(--color-text-primary);
	}

	.export__trigger:hover {
		border-color: var(--color-border-strong);
	}

	.export__trigger--primary {
		border-color: color-mix(in srgb, var(--color-accent) 72%, var(--color-border-default));
		background: var(--color-accent-action);
		color: #fff;
	}

	.export__trigger--primary:hover:not(:disabled) {
		border-color: var(--color-accent-action-hover);
		background: var(--color-accent-action-hover);
	}

	.export__trigger:disabled {
		opacity: 0.65;
		cursor: wait;
	}

	.export__menu {
		position: fixed;
		/*
		 * Above the inspector panel (45), which is the only other surface that can
		 * occupy the same screen area. At 40 the open History inspector covered
		 * this menu and swallowed clicks on Export, so the File menu was
		 * unreachable whenever a writer had History open. Menus opened from the
		 * toolbar are transient and must always win over a docked panel.
		 */
		z-index: 50;
		width: min(260px, calc(100vw - 16px));
		overflow-y: auto;
		padding: var(--space-1);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-panel);
	}

	.export__menu--above {
		transform: translateY(-100%);
	}

	.export__item {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: 7px var(--space-2);
		border-radius: var(--radius-sm);
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
		text-align: left;
	}

	.export__item:hover,
	.export__item:focus-visible {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.export__item--danger {
		color: var(--color-danger);
	}

	.export__item:disabled {
		opacity: 0.55;
		cursor: wait;
	}

	.export__heading {
		padding: var(--space-2) var(--space-2) var(--space-1);
		font-size: 0.625rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-secondary);
	}

	.export__sep {
		height: 1px;
		background: var(--color-border-subtle);
		margin: var(--space-1) 0;
	}
</style>
