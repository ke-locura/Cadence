<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import {
		formatCharacterCue,
		importFountainDocument,
		screenplayLayoutCssText,
		type ScreenplayElement
	} from '$lib/screenplay';

	type DraftPreviewBlockType =
		'action' | 'character' | 'dialogue' | 'parenthetical' | 'transition' | 'shot';

	interface DraftPreviewBlock {
		type: DraftPreviewBlockType;
		text: string;
	}

	interface Props {
		slugline: string;
		fountain?: string;
		body?: readonly DraftPreviewBlock[];
		bodyElements?: readonly ScreenplayElement[];
		sceneNumber?: number | string;
		warnings?: readonly string[];
		continuityQuestions?: readonly string[];
		busy?: boolean;
		inserting?: boolean;
		error?: string | null;
		oncancel: () => void | Promise<void>;
		ontryagain: () => void | Promise<void>;
		oninsert: () => void | Promise<void>;
		ondismisswarning: (index: number) => void;
		ondismissquestion: (index: number) => void;
	}

	let {
		slugline,
		fountain = '',
		body,
		bodyElements,
		sceneNumber,
		warnings = [],
		continuityQuestions = [],
		busy = false,
		inserting = false,
		error = null,
		oncancel,
		ontryagain,
		oninsert,
		ondismisswarning,
		ondismissquestion
	}: Props = $props();

	const layoutStyle = screenplayLayoutCssText();
	let pendingAction = $state<'retry' | 'insert' | null>(null);
	let localError = $state<string | null>(null);
	let previewViewport = $state<HTMLDivElement>();
	let reviewList = $state<HTMLUListElement>();

	const parsedBody = $derived.by(() => parseFountainBody(fountain));
	const mappedBody = $derived.by(() =>
		(bodyElements ?? [])
			.map(previewBlock)
			.filter((block): block is DraftPreviewBlock => block !== null)
	);
	const previewBody = $derived(
		body !== undefined ? body : bodyElements !== undefined ? mappedBody : parsedBody
	);
	const hasBody = $derived(previewBody.some((block) => block.text.trim().length > 0));
	const preparing = $derived(busy || pendingAction === 'retry');
	const insertionLocked = $derived(inserting || pendingAction === 'insert');
	const interactionLocked = $derived(preparing || insertionLocked);
	const visibleError = $derived(error ?? localError);
	const reviewCount = $derived(warnings.length + continuityQuestions.length);
	const statusText = $derived(
		insertionLocked
			? 'Inserting draft'
			: preparing
				? 'Preparing draft'
				: visibleError
					? 'Draft needs attention'
					: hasBody
						? 'Draft ready'
						: 'Draft preview is empty'
	);
	const dialogDescription = $derived(
		sceneNumber === undefined
			? 'Review the screenplay before inserting.'
			: `Review Scene ${sceneNumber} before inserting.`
	);

	function previewBlock(element: ScreenplayElement): DraftPreviewBlock | null {
		switch (element.type) {
			case 'action':
			case 'dialogue':
			case 'transition':
			case 'shot':
				return { type: element.type, text: element.text };
			case 'character':
				return {
					type: 'character',
					text: formatCharacterCue(element.metadata.name, element.metadata.extension)
				};
			case 'parenthetical':
				return {
					type: 'parenthetical',
					text: `(${element.text.replace(/^\(|\)$/gu, '').trim()})`
				};
			default:
				return null;
		}
	}

	function parseFountainBody(source: string): DraftPreviewBlock[] {
		if (source.trim().length === 0) return [];
		const result = importFountainDocument(source, {
			id: 'draft-preview',
			projectId: 'draft-preview',
			title: 'Draft preview'
		});
		if (!result.ok) return [];

		const content = result.document.elements
			.filter((element) => !element.hidden && !element.archived)
			.filter((element) => element.type !== 'title_page_field');
		const headingIndex = content.findIndex((element) => element.type === 'scene_heading');
		const sceneBody = headingIndex < 0 ? content : content.slice(headingIndex + 1);
		const nextHeadingIndex = sceneBody.findIndex((element) => element.type === 'scene_heading');
		const oneScene = nextHeadingIndex < 0 ? sceneBody : sceneBody.slice(0, nextHeadingIndex);
		return oneScene.map(previewBlock).filter((block): block is DraftPreviewBlock => block !== null);
	}

	async function runAction(
		action: 'retry' | 'insert',
		callback: () => void | Promise<void>
	): Promise<void> {
		if (interactionLocked) return;
		pendingAction = action;
		localError = null;
		try {
			await callback();
		} catch {
			localError =
				action === 'insert'
					? 'Draft could not be inserted. Your screenplay is unchanged.'
					: 'Draft could not be prepared. Try again.';
		} finally {
			pendingAction = null;
		}
	}

	async function cancel(): Promise<void> {
		if (insertionLocked) return;
		try {
			await oncancel();
		} catch {
			localError = 'The preview could not be closed. Try again.';
		}
	}

	function focusAfterDismiss(index: number): void {
		queueMicrotask(() => {
			const controls = Array.from(
				reviewList?.querySelectorAll<HTMLButtonElement>('[data-review-dismiss]') ?? []
			);
			const target = controls[Math.min(index, Math.max(0, controls.length - 1))];
			(target ?? previewViewport)?.focus();
		});
	}

	function dismissWarning(index: number): void {
		ondismisswarning(index);
		focusAfterDismiss(index);
	}

	function dismissQuestion(index: number): void {
		ondismissquestion(index);
		focusAfterDismiss(warnings.length + index);
	}
</script>

<Dialog
	title="Draft Scene"
	description={dialogDescription}
	onclose={() => void cancel()}
	dismissible={!insertionLocked}
	size="wide"
>
	<div class="draft-preview">
		<div class="draft-preview__status" role="status" aria-live="polite" aria-atomic="true">
			{statusText}
		</div>

		{#if visibleError}
			<p class="draft-preview__error" role="alert">{visibleError}</p>
		{/if}

		{#if reviewCount > 0}
			<section class="draft-preview__review" aria-labelledby="draft-review-heading">
				<div class="draft-preview__review-head">
					<h3 id="draft-review-heading">Review before inserting</h3>
					<span>{reviewCount} {reviewCount === 1 ? 'item' : 'items'}</span>
				</div>
				<ul bind:this={reviewList} class="draft-preview__chips">
					{#each warnings as warning, index (`warning:${index}:${warning}`)}
						<li class="draft-preview__chip" data-kind="warning">
							<span class="draft-preview__chip-kind">Warning</span>
							<span>{warning}</span>
							<button
								type="button"
								data-review-dismiss
								aria-label={`Dismiss warning: ${warning}`}
								onclick={() => dismissWarning(index)}
							>
								<X size={14} aria-hidden="true" />
							</button>
						</li>
					{/each}
					{#each continuityQuestions as question, index (`question:${index}:${question}`)}
						<li class="draft-preview__chip" data-kind="question">
							<span class="draft-preview__chip-kind">Question</span>
							<span>{question}</span>
							<button
								type="button"
								data-review-dismiss
								aria-label={`Dismiss question: ${question}`}
								onclick={() => dismissQuestion(index)}
							>
								<X size={14} aria-hidden="true" />
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<div
			bind:this={previewViewport}
			class="draft-preview__viewport"
			data-dialog-initial-focus
			role="region"
			tabindex="-1"
			aria-label={sceneNumber === undefined
				? 'Draft screenplay preview'
				: `Draft screenplay preview for Scene ${sceneNumber}`}
			aria-busy={interactionLocked}
		>
			{#if !hasBody}
				<p class="draft-preview__empty">
					{preparing ? 'Preparing draft' : 'No screenplay body to preview.'}
				</p>
			{/if}
			<article class="draft-preview__paper screenplay-page" style={layoutStyle}>
				<div class="sp-block sp-scene_heading draft-preview__slugline">{slugline}</div>
				{#each previewBody as block, index (`${block.type}:${index}:${block.text}`)}
					<div class={`sp-block sp-${block.type}`}>{block.text}</div>
				{/each}
			</article>
		</div>
	</div>

	{#snippet footer()}
		<Button variant="ghost" onclick={() => void cancel()} disabled={insertionLocked}>Cancel</Button>
		<Button
			variant="secondary"
			onclick={() => void runAction('retry', ontryagain)}
			disabled={interactionLocked}
		>
			Try Again
		</Button>
		<Button
			onclick={() => void runAction('insert', oninsert)}
			disabled={interactionLocked || !hasBody}
		>
			Insert Draft
		</Button>
	{/snippet}
</Dialog>

<style>
	.draft-preview {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.draft-preview__status {
		min-height: 1.25rem;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--color-text-secondary);
	}

	.draft-preview__error {
		padding: var(--space-3);
		border: 1px solid color-mix(in srgb, var(--color-danger) 55%, transparent);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--color-danger) 8%, transparent);
		color: var(--color-danger);
		font-size: 0.8125rem;
	}

	.draft-preview__review {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.draft-preview__review-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.draft-preview__review-head h3 {
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.draft-preview__review-head span {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.draft-preview__chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.draft-preview__chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		min-height: 32px;
		padding: 3px 3px 3px var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		font-size: 0.75rem;
		line-height: 1.35;
		color: var(--color-text-secondary);
	}

	.draft-preview__chip[data-kind='warning'] {
		border-color: color-mix(in srgb, var(--color-warning) 48%, var(--color-border-default));
	}

	.draft-preview__chip[data-kind='question'] {
		border-color: color-mix(in srgb, var(--color-accent) 42%, var(--color-border-default));
	}

	.draft-preview__chip-kind {
		flex: none;
		font-weight: 700;
		color: var(--color-text-primary);
	}

	.draft-preview__chip > span:not(.draft-preview__chip-kind) {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.draft-preview__chip button {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: var(--radius-sm);
		color: var(--color-text-muted);
	}

	.draft-preview__chip button:hover {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.draft-preview__viewport {
		max-height: min(62vh, 680px);
		overflow: auto;
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-background);
	}

	.draft-preview__empty {
		margin-bottom: var(--space-3);
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.draft-preview__paper.screenplay-page {
		min-height: calc(var(--sp-pad-top) + var(--sp-pad-bottom) + var(--sp-line-height) * 18);
		margin: 0 auto;
		box-shadow: 0 8px 24px rgb(0 0 0 / 24%);
	}

	.draft-preview__slugline {
		text-transform: none;
	}

	@media (pointer: coarse) {
		.draft-preview__chip button {
			width: 44px;
			height: 44px;
		}
	}

	@media (max-width: 600px) {
		.draft-preview__viewport {
			padding: var(--space-2);
		}

		.draft-preview__chip {
			width: 100%;
		}
	}
</style>
