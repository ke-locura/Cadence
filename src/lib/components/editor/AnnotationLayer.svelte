<script lang="ts">
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Highlighter from '@lucide/svelte/icons/highlighter';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Check from '@lucide/svelte/icons/check';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import { commentsRepo, beatsRepo } from '$lib/db';
	import type { ScriptComment, AnnotationColor } from '$lib/comments/types';
	import { ANNOTATION_COLORS } from '$lib/comments/types';
	import { logInternalError } from '$lib/util/logging';

	/**
	 * Notes, highlights and bookmarks in the margin.
	 *
	 * The markers sit beside the page rather than inside it, because a screenplay
	 * page has a fixed measure and anything interleaved with the text changes
	 * where the lines fall. A marker is aligned to the top of the element it is
	 * anchored to, so it moves when the writing does without touching pagination.
	 *
	 * Positions are read from the DOM after the page settles rather than
	 * calculated from the document, which keeps this layer ignorant of screenplay
	 * layout: whatever the editor renders, the marker lines up with it.
	 */

	interface Props {
		/** The editor host, whose blocks carry data-element-id. */
		host: HTMLElement | undefined;
		projectId: string;
		documentId: string;
		/** Bumped by the caller when the document changes, to re-measure. */
		revision: number;
		/** Current selection, when the writer has one inside the screenplay. */
		selection: { elementId: string; sceneId: string | null; text: string } | null;
		onbeatcreated?: () => void;
	}

	let { host, projectId, documentId, revision, selection, onbeatcreated }: Props = $props();

	let annotations = $state<ScriptComment[]>([]);
	let positions = $state<Map<string, number>>(new Map());
	let openId = $state<string | null>(null);
	let busy = $state(false);
	let notice = $state('');

	const KIND_ICON = { note: MessageSquare, highlight: Highlighter, bookmark: Bookmark };

	async function load(): Promise<void> {
		try {
			annotations = await commentsRepo.listComments(projectId, { documentId, parentId: null });
		} catch (error) {
			logInternalError('note-save', error);
		}
	}

	/**
	 * Where each anchored annotation sits on screen.
	 *
	 * Measured against the host's own box so the numbers are offsets inside the
	 * page rather than viewport coordinates, which survive scrolling.
	 */
	function measure(): void {
		if (!host) return;
		const base = host.getBoundingClientRect().top;
		const next = new Map<string, number>();
		for (const annotation of annotations) {
			if (!annotation.elementId) continue;
			const block = host.querySelector<HTMLElement>(
				`[data-element-id="${CSS.escape(annotation.elementId)}"]`
			);
			if (!block) continue;
			next.set(annotation.id, Math.round(block.getBoundingClientRect().top - base));
		}
		positions = next;
	}

	$effect(() => {
		void projectId;
		void documentId;
		void load();
	});

	// Re-measure when the page reflows. Two frames, because the editor lays out
	// after its own update and a single frame reads the previous positions.
	$effect(() => {
		void revision;
		void annotations;
		void host;
		const first = requestAnimationFrame(() => requestAnimationFrame(measure));
		return () => cancelAnimationFrame(first);
	});

	/** Anchored annotations, newest last so an older marker is never buried. */
	const placed = $derived(
		annotations
			.filter((annotation) => positions.has(annotation.id))
			.sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0))
	);

	const open = $derived(placed.find((annotation) => annotation.id === openId) ?? null);

	async function act(run: () => Promise<unknown>, message?: string): Promise<void> {
		if (busy) return;
		busy = true;
		try {
			await run();
			await load();
			if (message) notice = message;
		} catch (error) {
			logInternalError('note-save', error);
			notice = 'That could not be saved.';
		} finally {
			busy = false;
		}
	}

	async function createAnnotation(kind: 'note' | 'highlight' | 'bookmark'): Promise<void> {
		if (!selection) return;
		const text = selection.text.trim().slice(0, 300);
		await act(
			async () => {
				const base = {
					projectId,
					documentId,
					sceneId: selection.sceneId,
					elementId: selection.elementId,
					body: text.length > 0 ? text : 'Marked passage',
					authorId: 'local',
					authorName: 'You'
				};
				if (kind === 'highlight') await commentsRepo.createHighlight({ ...base, color: 'yellow' });
				else if (kind === 'bookmark')
					await commentsRepo.createBookmark({ ...base, label: text.slice(0, 60) || 'Bookmark' });
				else await commentsRepo.createNote(base);
			},
			`${kind === 'note' ? 'Note' : kind === 'highlight' ? 'Highlight' : 'Bookmark'} added.`
		);
	}

	/** The passage becomes an idea, and the beat remembers where it came from. */
	async function createBeatFrom(annotation: ScriptComment): Promise<void> {
		await act(async () => {
			await beatsRepo.createBeat({
				projectId,
				title: (annotation.label ?? annotation.body).slice(0, 80),
				description: annotation.body,
				sceneId: annotation.sceneId,
				sourceAnnotationId: annotation.id
			});
			onbeatcreated?.();
		}, 'Beat created from this passage.');
	}

	/**
	 * Moves a node to the end of <body>.
	 *
	 * The editor scales the page with a transform for its zoom control, and a
	 * transformed ancestor becomes the containing block for `position: fixed`.
	 * The floating bars were therefore pinned to the bottom of the whole scaled
	 * page - present in the DOM, far off screen. They have to live outside it.
	 */
	function portal(node: HTMLElement) {
		const home = node.parentNode;
		document.body.appendChild(node);
		return {
			destroy() {
				// Handed back before Svelte unmounts it. Left in the body, the
				// framework's own removal looks for it under a parent it no longer
				// has, throws, and takes the whole client-side navigation with it.
				home?.appendChild(node);
			}
		};
	}

	$effect(() => {
		if (!notice) return;
		const timer = setTimeout(() => (notice = ''), 2600);
		return () => clearTimeout(timer);
	});
</script>

<!--
	Markers live in the page's own coordinate space, beside the text.

	The container carries a role because `aria-label` on a bare div is prohibited
	and simply ignored: without it the group of markers had a name nothing could
	read. `group` is the honest description of what this is - a set of related
	controls in the margin.
-->
<div class="markers" role="group" aria-label="Annotations">
	{#each placed as annotation (annotation.id)}
		{@const Icon = KIND_ICON[annotation.kind]}
		<button
			type="button"
			class="marker"
			class:is-open={openId === annotation.id}
			data-kind={annotation.kind}
			data-color={annotation.color ?? undefined}
			style={`top:${positions.get(annotation.id)}px`}
			aria-label={`${annotation.kind}: ${annotation.label ?? annotation.body.slice(0, 60)}`}
			aria-expanded={openId === annotation.id}
			onclick={() => (openId = openId === annotation.id ? null : annotation.id)}
		>
			<Icon size={13} aria-hidden="true" />
		</button>
	{/each}
</div>

{#if open}
	<div class="popover" use:portal role="dialog" aria-label="Annotation">
		<header class="popover__head">
			<span class="popover__kind">{open.kind}</span>
			{#if open.status === 'resolved'}<span class="popover__done">Resolved</span>{/if}
		</header>

		{#if open.label}<p class="popover__label">{open.label}</p>{/if}
		<p class="popover__body">{open.body}</p>

		<p class="popover__meta">
			{open.authorName} · {new Date(open.createdAt).toLocaleDateString()}
		</p>

		{#if open.kind === 'highlight'}
			<div class="swatches" role="group" aria-label="Highlight colour">
				{#each ANNOTATION_COLORS as color (color)}
					<button
						type="button"
						class="swatch"
						class:is-current={open.color === color}
						data-color={color}
						aria-label={color}
						onclick={() =>
							void act(() =>
								commentsRepo.updateAnnotationMarking(projectId, open.id, {
									color: color as AnnotationColor
								})
							)}
					></button>
				{/each}
			</div>
		{/if}

		<div class="popover__actions">
			<button type="button" onclick={() => void createBeatFrom(open)}>
				<Lightbulb size={13} aria-hidden="true" /> Create beat
			</button>
			{#if open.status === 'open'}
				<button
					type="button"
					onclick={() => void act(() => commentsRepo.resolveComment(projectId, open.id))}
				>
					<Check size={13} aria-hidden="true" /> Resolve
				</button>
			{:else}
				<button
					type="button"
					onclick={() => void act(() => commentsRepo.reopenComment(projectId, open.id))}
				>
					Reopen
				</button>
			{/if}
			<button
				type="button"
				class="is-danger"
				onclick={() => {
					const id = open.id;
					openId = null;
					void act(() => commentsRepo.deleteComment(projectId, id));
				}}
			>
				<Trash2 size={13} aria-hidden="true" /> Delete
			</button>
		</div>
	</div>
{/if}

<!-- Selection actions: only the things that can be done to a selection. -->
{#if selection && selection.text.trim().length > 0}
	<div class="selection" use:portal role="group" aria-label="Actions for the selected passage">
		<button type="button" onclick={() => void createAnnotation('highlight')}>
			<Highlighter size={14} aria-hidden="true" /> Highlight
		</button>
		<button type="button" onclick={() => void createAnnotation('note')}>
			<MessageSquare size={14} aria-hidden="true" /> Note
		</button>
		<button type="button" onclick={() => void createAnnotation('bookmark')}>
			<Bookmark size={14} aria-hidden="true" /> Bookmark
		</button>
	</div>
{/if}

{#if notice}
	<p class="notice" use:portal role="status">{notice}</p>
{/if}

<style>
	.markers {
		position: absolute;
		inset: 0 auto 0 0;
		width: 0;
		pointer-events: none;
	}

	/*
	 * Beside the page, not in it. A marker never occupies a column the
	 * screenplay uses, so pagination cannot be affected by how many notes a
	 * writer leaves.
	 */
	.marker {
		position: absolute;
		left: -34px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
		color: var(--color-text-muted);
		pointer-events: auto;
		transition: border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.marker:hover,
	.marker.is-open,
	.marker:focus-visible {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.marker[data-kind='highlight'] {
		color: #b58900;
	}
	.marker[data-color='blue'] {
		color: #4a7fd0;
	}
	.marker[data-color='green'] {
		color: #4f9a72;
	}
	.marker[data-color='pink'] {
		color: #c56aa0;
	}
	.marker[data-color='orange'] {
		color: #cf7a3a;
	}
	.marker[data-color='indigo'] {
		color: var(--color-accent-bright);
	}
	.marker[data-color='red'] {
		color: var(--color-danger);
	}

	/*
	 * In the margin to the right of the page, where a script's own notes go.
	 * The first attempt put it left of the markers, which pushed it under the
	 * sidebar and off the screen entirely - visible only once rendered.
	 */
	/*
	 * Docked at the side rather than beside its marker. Anchoring it to the
	 * margin put it under the sidebar at first and clipped off the right edge
	 * once moved; the page's margins are not reliably wide enough for a card.
	 */
	.popover {
		position: fixed;
		right: var(--space-6);
		/* Clear of the notice, which keeps the lane along the foot to itself. */
		bottom: calc(var(--space-8) + 44px);
		z-index: 40;
		z-index: 20;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		width: min(300px, 78vw);
		padding: var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-3);
	}

	.popover__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.popover__kind {
		font-size: var(--text-2xs);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.popover__done {
		font-size: var(--text-2xs);
		color: var(--color-success, var(--color-text-muted));
	}

	.popover__label {
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--color-text-primary);
	}

	.popover__body {
		max-height: 8em;
		overflow-y: auto;
		font-size: var(--text-sm);
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.popover__meta {
		font-size: var(--text-2xs);
		color: var(--color-text-muted);
	}

	.swatches {
		display: flex;
		gap: var(--space-1);
	}

	.swatch {
		width: 16px;
		height: 16px;
		border: 1px solid var(--color-border-default);
		border-radius: 50%;
	}

	.swatch.is-current {
		outline: 2px solid var(--color-accent);
		outline-offset: 1px;
	}

	.swatch[data-color='yellow'] {
		background: #d8b13a;
	}
	.swatch[data-color='blue'] {
		background: #4a7fd0;
	}
	.swatch[data-color='green'] {
		background: #4f9a72;
	}
	.swatch[data-color='pink'] {
		background: #c56aa0;
	}
	.swatch[data-color='orange'] {
		background: #cf7a3a;
	}
	.swatch[data-color='indigo'] {
		background: #7c56c4;
	}
	.swatch[data-color='red'] {
		background: #c25563;
	}

	.popover__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		padding-top: var(--space-2);
		border-top: 1px solid var(--color-border-subtle);
	}

	.popover__actions button,
	.selection button {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px var(--space-2);
		border-radius: var(--radius-sm);
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.popover__actions button:hover,
	.selection button:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.popover__actions button.is-danger:hover {
		color: var(--color-danger);
	}

	/* Pinned rather than floating at the caret: a toolbar that chases the mouse
	   is a toolbar that covers the line being read. */
	.selection {
		position: fixed;
		bottom: var(--space-8);
		left: 50%;
		z-index: 30;
		display: flex;
		gap: var(--space-1);
		padding: var(--space-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-3);
		transform: translateX(-50%);
	}

	.notice {
		position: fixed;
		bottom: var(--space-8);
		right: var(--space-8);
		z-index: 30;
		padding: var(--space-2) var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	@media (prefers-reduced-motion: reduce) {
		.marker {
			transition: none;
		}
	}
</style>
