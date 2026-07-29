<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		DEFAULT_PDF_OPTIONS,
		paginateDocument,
		sanitizePdfFileName,
		US_LETTER_LAYOUT,
		type PageFragment,
		type PdfExportOptions
	} from '$lib/screenplay';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import { logInternalError } from '$lib/util/logging';

	interface Props {
		session: EditorSession;
		onclose: () => void;
		onhome?: () => void | Promise<void>;
	}

	let { session, onclose, onhome }: Props = $props();
	let pageIndex = $state(0);
	let pageDirection = $state<'next' | 'previous'>('next');
	let zoom = $state(0.85);
	let exporting = $state(false);
	let exportError = $state<string | null>(null);
	let paginationRetry = $state(0);
	let options = $state<PdfExportOptions>({
		...DEFAULT_PDF_OPTIONS,
		fileName: ''
	});
	const paginationState = $derived.by(() => {
		void paginationRetry;
		try {
			return {
				pagination: paginateDocument(session.document, US_LETTER_LAYOUT, {
					includeProductionNotes: options.includeProductionNotes,
					includeGeneratedTitlePage: options.includeTitlePage
				}),
				error: null
			};
		} catch (error) {
			logInternalError('pagination', error);
			return {
				pagination: {
					pages: [],
					elementPlacements: {},
					continuationFragments: [],
					pageCount: 0,
					warnings: [],
					layoutVersion: US_LETTER_LAYOUT.layoutVersion
				},
				error: "Cadence couldn't paginate this screenplay. Your writing is safe."
			};
		}
	});
	const pagination = $derived(paginationState.pagination);
	$effect(() => {
		if (!options.fileName) options.fileName = sanitizePdfFileName(session.project.title);
	});

	const visiblePages = $derived(
		options.includeTitlePage
			? pagination.pages
			: pagination.pages.filter((page) => page.kind !== 'title')
	);
	const activePage = $derived(
		visiblePages[Math.min(pageIndex, Math.max(0, visiblePages.length - 1))]
	);
	const activeScriptPageNumber = $derived(
		visiblePages.slice(0, pageIndex + 1).filter((page) => page.kind === 'script').length
	);

	function showFragment(fragment: PageFragment): boolean {
		if (fragment.type !== 'note') return true;
		if (!options.includeProductionNotes) return false;
		const source = session.document.elements.find(
			(element) => element.id === fragment.sourceElementId
		);
		return source?.type === 'note' && source.metadata.noteKind === 'production';
	}

	function hasRevisionMark(fragment: PageFragment): boolean {
		if (!options.includeRevisionMarks) return false;
		return Boolean(
			session.document.elements.find((element) => element.id === fragment.sourceElementId)
				?.formatting.revisionColor
		);
	}

	function fragmentStyle(fragment: PageFragment): string {
		const left = US_LETTER_LAYOUT.page.marginLeftPt + fragment.indentPt;
		const top =
			US_LETTER_LAYOUT.page.marginTopPt + fragment.startLine * US_LETTER_LAYOUT.lineHeightPt;
		return `left:${(left / US_LETTER_LAYOUT.page.widthPt) * 100}%;top:${(top / US_LETTER_LAYOUT.page.heightPt) * 100}%;width:${(fragment.widthPt / US_LETTER_LAYOUT.page.widthPt) * 100}%;text-align:${fragment.alignment}`;
	}

	function goToPage(nextIndex: number): void {
		const clamped = Math.max(0, Math.min(visiblePages.length - 1, nextIndex));
		if (clamped === pageIndex) return;
		pageDirection = clamped > pageIndex ? 'next' : 'previous';
		pageIndex = clamped;
	}

	function download(blob: Blob, fileName: string): void {
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = fileName;
		anchor.click();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	async function exportPdf(): Promise<void> {
		if (exporting) return;
		exporting = true;
		exportError = null;
		try {
			if (paginationState.error) throw new Error(paginationState.error);
			await session.saveNow();
			if (session.saveStatus === 'error') throw new Error('Save failed before export.');
			const fileName = sanitizePdfFileName(options.fileName || session.project.title);
			const { generateScreenplayPdf } = await import('$lib/screenplay/pdf');
			const blob = await generateScreenplayPdf(session.document, pagination, {
				...options,
				fileName
			});
			download(blob, fileName);
			session.notice = `PDF exported as ${fileName}.`;
		} catch (error) {
			logInternalError('pdf-export', error);
			exportError = "Cadence couldn't generate the PDF. Your screenplay is safe.";
		} finally {
			exporting = false;
		}
	}
</script>

<Dialog
	title="Print preview"
	description={paginationState.error
		? 'Preview temporarily unavailable'
		: `${pagination.pageCount} pages · shared screenplay layout`}
	{onclose}
	{onhome}
>
	<div class="preview">
		{#if paginationState.error}
			<div class="preview__pagination-error" role="alert">
				<span>{paginationState.error}</span>
				<button type="button" onclick={() => (paginationRetry += 1)}>Retry</button>
			</div>
		{/if}
		<div class="preview__controls" aria-label="Preview navigation">
			<button
				type="button"
				aria-label="Previous page"
				disabled={pageIndex === 0}
				onclick={() => goToPage(pageIndex - 1)}
			>
				<ChevronLeft size={16} aria-hidden="true" />
			</button>
			<label>
				<span class="sr-only">Preview page</span>
				<input
					type="number"
					min="1"
					max={visiblePages.length}
					value={pageIndex + 1}
					onchange={(event) => goToPage(Number(event.currentTarget.value) - 1)}
				/>
				<span> / {visiblePages.length}</span>
			</label>
			<button
				type="button"
				aria-label="Next page"
				disabled={pageIndex >= visiblePages.length - 1}
				onclick={() => goToPage(pageIndex + 1)}
			>
				<ChevronRight size={16} aria-hidden="true" />
			</button>
			<span class="preview__spacer"></span>
			<button
				type="button"
				aria-label="Zoom out"
				onclick={() => (zoom = Math.max(0.5, zoom - 0.1))}
			>
				<ZoomOut size={16} aria-hidden="true" />
			</button>
			<span>{Math.round(zoom * 100)}%</span>
			<button
				type="button"
				aria-label="Zoom in"
				onclick={() => (zoom = Math.min(1.25, zoom + 0.1))}
			>
				<ZoomIn size={16} aria-hidden="true" />
			</button>
		</div>

		<div class="preview__viewport">
			{#if activePage}
				<div
					class="preview__scale"
					style={`--preview-zoom:${zoom};--preview-page-width:${US_LETTER_LAYOUT.page.widthPt}px;--preview-page-height:${US_LETTER_LAYOUT.page.heightPt}px;--preview-line-height:${US_LETTER_LAYOUT.lineHeightPt}px`}
				>
					{#key pageIndex}
						<div
							class="preview__motion"
							class:preview__motion--previous={pageDirection === 'previous'}
						>
							<article class="preview__page" aria-label={`Preview page ${pageIndex + 1}`}>
								{#each activePage.fragments as fragment (fragment.id)}
									{#if showFragment(fragment)}
										<div
											class="preview__fragment"
											class:preview__fragment--generated={fragment.generated !== 'none'}
											data-source-element-id={fragment.sourceElementId}
											style={fragmentStyle(fragment)}
										>
											{fragment.text}
										</div>
										{#if hasRevisionMark(fragment)}
											<span
												class="preview__revision-mark"
												style={`top:${((US_LETTER_LAYOUT.page.marginTopPt + fragment.startLine * US_LETTER_LAYOUT.lineHeightPt) / US_LETTER_LAYOUT.page.heightPt) * 100}%`}
												aria-label="Revised element">*</span
											>
										{/if}
										{#if options.includeSceneNumbers && fragment.sceneNumber}
											<span
												class="preview__scene-number"
												style={`top:${((US_LETTER_LAYOUT.page.marginTopPt + fragment.startLine * US_LETTER_LAYOUT.lineHeightPt) / US_LETTER_LAYOUT.page.heightPt) * 100}%`}
											>
												{fragment.sceneNumber}
											</span>
										{/if}
									{/if}
								{/each}
								{#if options.includePageNumbers && activePage.kind === 'script' && activeScriptPageNumber > 1}
									<span class="preview__page-number">{activeScriptPageNumber}</span>
								{/if}
							</article>
						</div>
					{/key}
				</div>
			{/if}
		</div>

		<fieldset class="preview__settings">
			<legend>PDF options</legend>
			<label class="preview__filename">
				<span>File name</span>
				<input bind:value={options.fileName} />
			</label>
			<div class="preview__checks">
				<label><input type="checkbox" bind:checked={options.includeTitlePage} /> Title page</label>
				<label
					><input type="checkbox" bind:checked={options.includeSceneNumbers} /> Scene numbers</label
				>
				<label
					><input type="checkbox" bind:checked={options.includePageNumbers} /> Page numbers</label
				>
				<label
					><input type="checkbox" bind:checked={options.includeProductionNotes} /> Production notes</label
				>
			</div>
		</fieldset>
		{#if exportError}<p class="preview__error" role="alert">{exportError}</p>{/if}
	</div>

	{#snippet footer()}
		<Button variant="secondary" onclick={onclose}>Return to editor</Button>
		<Button onclick={exportPdf} disabled={exporting || Boolean(paginationState.error)}>
			<Download size={16} aria-hidden="true" />
			{exporting ? 'Generating PDF' : 'Download PDF'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.preview {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.preview__controls {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: 0.75rem;
	}
	.preview__controls button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
	}
	.preview__controls button:disabled {
		opacity: 0.45;
	}
	.preview__controls input {
		width: 48px;
		height: 30px;
		padding: 0 6px;
		text-align: center;
	}
	.preview__spacer {
		flex: 1;
	}
	.preview__viewport {
		height: min(52vh, 560px);
		overflow: auto;
		padding: var(--space-4);
		background: var(--color-background);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
	}
	.preview__scale {
		width: calc(var(--preview-page-width) * var(--preview-zoom));
		height: calc(var(--preview-page-height) * var(--preview-zoom));
		margin: 0 auto;
	}
	.preview__page {
		position: relative;
		width: var(--preview-page-width);
		height: var(--preview-page-height);
		transform: scale(var(--preview-zoom));
		transform-origin: top left;
		background: white;
		color: #111;
		box-shadow: var(--shadow-panel);
		overflow: hidden;
		font-family: 'Courier New', monospace;
		font-size: 12px;
		line-height: var(--preview-line-height);
	}
	.preview__motion {
		animation: cadence-page-next-enter var(--motion-duration-panel) var(--motion-ease-enter);
		will-change: transform, opacity;
	}
	.preview__motion--previous {
		animation-name: cadence-page-previous-enter;
	}
	.preview__fragment {
		position: absolute;
		white-space: pre-wrap;
	}
	.preview__fragment--generated {
		font-weight: 700;
	}
	.preview__scene-number {
		position: absolute;
		left: 40px;
	}
	.preview__revision-mark {
		position: absolute;
		right: 54px;
		font-weight: 700;
	}
	.preview__page-number {
		position: absolute;
		top: 30px;
		right: 70px;
	}
	.preview__settings {
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		padding: var(--space-3);
	}
	.preview__settings legend {
		padding: 0 6px;
		font-size: 0.8125rem;
		font-weight: 600;
	}
	.preview__filename {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-bottom: var(--space-3);
		font-size: 0.75rem;
	}
	.preview__filename input {
		height: 36px;
		padding: 0 var(--space-2);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
	}
	.preview__checks {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-2);
		font-size: 0.75rem;
	}
	.preview__checks label {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.preview__error {
		color: var(--color-danger);
		font-size: 0.8125rem;
	}
	.preview__pagination-error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-danger);
		font-size: 0.8125rem;
		color: var(--color-danger);
	}
	.preview__pagination-error button {
		font-weight: 600;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
	@media (max-width: 560px) {
		.preview__checks {
			grid-template-columns: 1fr;
		}
	}
</style>
