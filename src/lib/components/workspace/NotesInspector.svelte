<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import MessageSquarePlus from '@lucide/svelte/icons/message-square-plus';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { commentsRepo, notesRepo, type ScriptComment } from '$lib/db';
	import { relativeTime } from '$lib/project/types';
	import { SCRIPT_COMMENT_BODY_MAX_LENGTH, type ScriptCommentStatus } from '$lib/comments/types';
	import type { ElementType } from '$lib/screenplay';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';

	interface Props {
		session: EditorSession;
	}

	type CommentFilter = ScriptCommentStatus | 'all';
	type NoteStatus = 'loading' | 'idle' | 'saving' | 'saved' | 'error';
	type DraftAnchor = { sceneId: string | null; elementId: string };

	const LOCAL_AUTHOR_ID = 'cadence-local-writer';
	const ELEMENT_LABELS: Record<ElementType, string> = {
		scene_heading: 'Scene heading',
		action: 'Action',
		character: 'Character',
		dialogue: 'Dialogue',
		parenthetical: 'Parenthetical',
		transition: 'Transition',
		shot: 'Shot',
		centered: 'Centered',
		lyrics: 'Lyrics',
		section: 'Section',
		note: 'Script note',
		act_break: 'Act break',
		page_break: 'Page break',
		title_page_field: 'Title page'
	};

	let { session }: Props = $props();

	let noteBody = $state('');
	let noteStatus = $state<NoteStatus>('loading');
	let noteError = $state<string | null>(null);
	let noteTimer: ReturnType<typeof setTimeout> | null = null;
	let noteChangeVersion = 0;

	let comments = $state<ScriptComment[]>([]);
	let commentsLoaded = $state(false);
	let commentsError = $state<string | null>(null);
	let commentsRefreshKey = $state(0);
	let commentFilter = $state<CommentFilter>('open');
	let commentBody = $state('');
	let draftAnchor = $state<DraftAnchor | null>(null);
	let composerError = $state<string | null>(null);
	let posting = $state(false);
	let workingId = $state<string | null>(null);
	let actionError = $state<{ id: string; message: string } | null>(null);
	let confirmingDeleteId = $state<string | null>(null);

	const openCount = $derived(comments.filter((comment) => comment.status === 'open').length);
	const resolvedCount = $derived(comments.length - openCount);
	const visibleComments = $derived(
		comments.filter((comment) => commentFilter === 'all' || comment.status === commentFilter)
	);
	const composerAnchor = $derived.by<DraftAnchor | null>(() => {
		if (draftAnchor) return draftAnchor;
		return session.selection.elementId
			? { sceneId: session.selection.sceneId, elementId: session.selection.elementId }
			: null;
	});

	$effect(() => {
		const projectId = session.project.id;
		let cancelled = false;
		noteStatus = 'loading';
		noteError = null;
		notesRepo
			.getNote(projectId)
			.then((note) => {
				if (cancelled) return;
				noteBody = note?.body ?? '';
				noteStatus = 'idle';
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				noteStatus = 'error';
				noteError = messageFrom(error, 'Project notes could not be loaded from local storage.');
			});
		return () => {
			cancelled = true;
			if (noteTimer) {
				clearTimeout(noteTimer);
				noteTimer = null;
				void notesRepo.flushStagedNote(projectId);
			}
		};
	});

	$effect(() => {
		const projectId = session.project.id;
		void commentsRefreshKey;
		let cancelled = false;
		commentsLoaded = false;
		commentsError = null;
		commentsRepo
			.listComments(projectId)
			.then((stored) => {
				if (cancelled) return;
				comments = stored;
				commentsLoaded = true;
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				commentsLoaded = true;
				commentsError = messageFrom(error, 'Comments could not be loaded from local storage.');
			});
		return () => {
			cancelled = true;
		};
	});

	function messageFrom(error: unknown, fallback: string): string {
		return error instanceof Error ? error.message : fallback;
	}

	function localAuthorName(): string {
		return session.document.metadata.author?.trim() || 'Local writer';
	}

	async function persistProjectNote(projectId: string, version: number): Promise<void> {
		try {
			await notesRepo.flushStagedNote(projectId);
			if (version === noteChangeVersion && projectId === session.project.id) {
				noteStatus = 'saved';
				noteError = null;
			}
		} catch (error) {
			if (version === noteChangeVersion && projectId === session.project.id) {
				noteStatus = 'error';
				noteError = messageFrom(error, 'Project notes could not be saved locally.');
			}
		}
	}

	function onNoteInput(value: string): void {
		noteBody = value;
		notesRepo.stageNote(session.project.id, value);
		noteStatus = 'saving';
		noteError = null;
		noteChangeVersion += 1;
		const version = noteChangeVersion;
		const projectId = session.project.id;
		if (noteTimer) clearTimeout(noteTimer);
		noteTimer = setTimeout(() => {
			noteTimer = null;
			void persistProjectNote(projectId, version);
		}, 600);
	}

	function onCommentInput(value: string): void {
		if (commentBody.trim().length === 0 && value.trim().length > 0 && session.selection.elementId) {
			draftAnchor = {
				sceneId: session.selection.sceneId,
				elementId: session.selection.elementId
			};
		}
		commentBody = value;
		if (value.length === 0) draftAnchor = null;
		composerError = null;
	}

	function submitComment(event: SubmitEvent): void {
		event.preventDefault();
		void postComment();
	}

	async function postComment(): Promise<void> {
		if (posting) return;
		const anchor = composerAnchor;
		if (!anchor) {
			composerError = 'Place the cursor in a screenplay block before adding a comment.';
			return;
		}
		if (commentBody.trim().length === 0) {
			composerError = 'Write a comment before posting.';
			return;
		}

		posting = true;
		composerError = null;
		try {
			await session.saveNow();
			if (session.saveStatus === 'error') {
				throw new Error(session.saveError ?? 'Save the screenplay before adding a comment.');
			}
			await commentsRepo.createComment({
				projectId: session.project.id,
				documentId: session.document.id,
				sceneId: anchor.sceneId,
				elementId: anchor.elementId,
				body: commentBody,
				authorId: LOCAL_AUTHOR_ID,
				authorName: localAuthorName()
			});
			commentBody = '';
			draftAnchor = null;
			commentFilter = 'open';
			commentsRefreshKey += 1;
		} catch (error) {
			composerError = messageFrom(error, 'The comment could not be saved locally.');
		} finally {
			posting = false;
		}
	}

	async function changeStatus(comment: ScriptComment): Promise<void> {
		if (workingId) return;
		workingId = comment.id;
		actionError = null;
		confirmingDeleteId = null;
		try {
			if (comment.status === 'open') {
				await commentsRepo.resolveComment(session.project.id, comment.id, comment.version);
			} else {
				await commentsRepo.reopenComment(session.project.id, comment.id, comment.version);
			}
			commentsRefreshKey += 1;
		} catch (error) {
			actionError = {
				id: comment.id,
				message: messageFrom(error, 'The comment status could not be updated.')
			};
		} finally {
			workingId = null;
		}
	}

	async function deleteComment(comment: ScriptComment): Promise<void> {
		if (workingId) return;
		workingId = comment.id;
		actionError = null;
		try {
			await commentsRepo.deleteComment(session.project.id, comment.id);
			confirmingDeleteId = null;
			commentsRefreshKey += 1;
		} catch (error) {
			actionError = {
				id: comment.id,
				message: messageFrom(error, 'The comment could not be deleted.')
			};
		} finally {
			workingId = null;
		}
	}

	function anchorLabel(
		comment: Pick<ScriptComment, 'documentId' | 'sceneId' | 'elementId'>
	): string {
		if (comment.documentId !== session.document.id) return 'Another screenplay in this project';
		const scene = comment.sceneId
			? session.scenes.find((candidate) => candidate.id === comment.sceneId)
			: null;
		const element = comment.elementId
			? session.document.elements.find((candidate) => candidate.id === comment.elementId)
			: null;
		const sceneLabel = scene
			? `Scene ${scene.sceneNumber ?? scene.number}: ${scene.heading}`
			: comment.sceneId
				? 'Removed scene'
				: 'Document';
		if (!comment.elementId) return sceneLabel;
		return `${sceneLabel} · ${element ? ELEMENT_LABELS[element.type] : 'Detached block'}`;
	}

	function anchorExcerpt(comment: ScriptComment): string | null {
		if (comment.documentId !== session.document.id || !comment.elementId) return null;
		const text = session.document.elements.find(
			(element) => element.id === comment.elementId
		)?.text;
		if (!text?.trim()) return null;
		const excerpt = (
			comment.rangeStart !== null && comment.rangeEnd !== null
				? text.slice(comment.rangeStart, comment.rangeEnd)
				: text
		).trim();
		if (!excerpt) return null;
		return excerpt.length > 100 ? `${excerpt.slice(0, 97)}…` : excerpt;
	}
</script>

<div class="notes-comments">
	<section class="panel-section" aria-labelledby="project-note-heading">
		<div class="section-head">
			<div>
				<h3 id="project-note-heading">Project note</h3>
				<p>Private working notes kept outside the screenplay.</p>
			</div>
			{#if noteStatus === 'loading'}<span class="save-status">Loading</span>{/if}
			{#if noteStatus === 'saving'}<span class="save-status">Saving</span>{/if}
			{#if noteStatus === 'saved'}<span class="save-status save-status--ok">Saved</span>{/if}
			{#if noteStatus === 'error'}<span class="save-status save-status--error">Not saved</span>{/if}
		</div>
		<textarea
			class="project-note"
			aria-label="Project note"
			placeholder="Ideas, research, questions, next-pass goals"
			disabled={noteStatus === 'loading'}
			value={noteBody}
			oninput={(event) => onNoteInput(event.currentTarget.value)}></textarea>
		{#if noteError}<p class="error" role="alert">{noteError}</p>{/if}
	</section>

	<section class="panel-section panel-section--comments" aria-labelledby="comments-heading">
		<div class="section-head">
			<div>
				<h3 id="comments-heading">Comments</h3>
				<p>Local feedback anchored to screenplay blocks.</p>
			</div>
			<span class="comment-count">{comments.length}</span>
		</div>

		<form class="composer" onsubmit={submitComment}>
			<div class="composer__anchor">
				<span>Current block</span>
				<strong>
					{composerAnchor
						? anchorLabel({
								documentId: session.document.id,
								sceneId: composerAnchor.sceneId,
								elementId: composerAnchor.elementId
							})
						: 'Place the cursor in the screenplay'}
				</strong>
			</div>
			<textarea
				aria-label="Comment on current screenplay block"
				placeholder="Add a focused note for this block"
				maxlength={SCRIPT_COMMENT_BODY_MAX_LENGTH}
				disabled={!composerAnchor || posting}
				value={commentBody}
				oninput={(event) => onCommentInput(event.currentTarget.value)}></textarea>
			<div class="composer__footer">
				<span>{localAuthorName()} · Local only</span>
				<button
					type="submit"
					disabled={!composerAnchor || commentBody.trim().length === 0 || posting}
				>
					<MessageSquarePlus size={14} aria-hidden="true" />
					{posting ? 'Posting' : 'Post comment'}
				</button>
			</div>
			{#if composerError}<p class="error" role="alert">{composerError}</p>{/if}
		</form>

		<div class="filters" role="group" aria-label="Filter comments">
			<button
				type="button"
				aria-pressed={commentFilter === 'open'}
				onclick={() => (commentFilter = 'open')}
			>
				Open <span>{openCount}</span>
			</button>
			<button
				type="button"
				aria-pressed={commentFilter === 'resolved'}
				onclick={() => (commentFilter = 'resolved')}
			>
				Resolved <span>{resolvedCount}</span>
			</button>
			<button
				type="button"
				aria-pressed={commentFilter === 'all'}
				onclick={() => (commentFilter = 'all')}
			>
				All <span>{comments.length}</span>
			</button>
		</div>

		{#if commentsError}<p class="error" role="alert">{commentsError}</p>{/if}
		{#if !commentsLoaded}
			<p class="comments-empty">Loading local comments</p>
		{:else if visibleComments.length === 0}
			<p class="comments-empty">
				{commentFilter === 'open'
					? 'No open comments.'
					: commentFilter === 'resolved'
						? 'No resolved comments.'
						: 'No comments yet.'}
			</p>
		{:else}
			<ul class="comment-list">
				{#each visibleComments as comment (comment.id)}
					{@const excerpt = anchorExcerpt(comment)}
					<li class="comment" data-status={comment.status}>
						<div class="comment__head">
							<strong>{comment.authorName}</strong>
							<span class="comment__status">{comment.status}</span>
						</div>
						<p class="comment__body">{comment.body}</p>
						<div class="comment__anchor">
							<strong>{anchorLabel(comment)}</strong>
							{#if excerpt}<span>“{excerpt}”</span>{/if}
						</div>
						<p class="comment__meta">
							{relativeTime(comment.createdAt)}
							{#if comment.parentId}
								· Reply{/if}
						</p>

						{#if confirmingDeleteId === comment.id}
							<div class="confirm">
								<p>
									Delete this comment{comment.parentId ? '' : ' and its replies'}? This cannot be
									undone.
								</p>
								<div>
									<button
										type="button"
										class="button button--danger"
										disabled={workingId === comment.id}
										onclick={() => deleteComment(comment)}
									>
										{workingId === comment.id ? 'Deleting' : 'Delete'}
									</button>
									<button
										type="button"
										class="button"
										disabled={workingId === comment.id}
										onclick={() => (confirmingDeleteId = null)}>Cancel</button
									>
								</div>
							</div>
						{:else}
							<div class="comment__actions">
								<button
									type="button"
									disabled={workingId === comment.id}
									onclick={() => changeStatus(comment)}
								>
									{#if comment.status === 'open'}
										<Check size={13} aria-hidden="true" /> Resolve
									{:else}
										<RotateCcw size={13} aria-hidden="true" /> Reopen
									{/if}
								</button>
								<button
									type="button"
									class="comment__delete"
									disabled={workingId === comment.id}
									onclick={() => {
										confirmingDeleteId = comment.id;
										actionError = null;
									}}
								>
									<Trash2 size={13} aria-hidden="true" /> Delete
								</button>
							</div>
						{/if}
						{#if actionError?.id === comment.id}
							<p class="error" role="alert">{actionError.message}</p>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<style>
	.notes-comments {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-4);
	}

	.panel-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.panel-section--comments {
		padding-top: var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
	}

	.section-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.section-head h3 {
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.section-head p {
		margin-top: 3px;
		font-size: 0.6875rem;
		line-height: 1.45;
		color: var(--color-text-muted);
	}

	.save-status,
	.comment-count {
		flex: 0 0 auto;
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.save-status--ok {
		color: var(--color-success);
	}

	.save-status--error {
		color: var(--color-danger);
	}

	.comment-count {
		min-width: 22px;
		padding: 2px 6px;
		border-radius: 999px;
		background: var(--color-surface-3);
		text-align: center;
	}

	.project-note,
	.composer textarea {
		width: 100%;
		padding: var(--space-3);
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-family: inherit;
		font-size: 0.8125rem;
		line-height: 1.55;
		resize: vertical;
	}

	.project-note {
		min-height: 150px;
	}

	.composer textarea {
		min-height: 88px;
	}

	.project-note:focus-visible,
	.composer textarea:focus-visible {
		border-color: var(--color-accent);
	}

	.project-note:disabled,
	.composer textarea:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.composer {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.composer__anchor {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.composer__anchor > span {
		font-size: 0.5625rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.composer__anchor strong {
		overflow: hidden;
		font-size: 0.6875rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-secondary);
	}

	.composer__footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.composer__footer > span {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.composer__footer button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-md);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.6875rem;
		font-weight: 600;
	}

	.composer__footer button:hover:not(:disabled) {
		background: var(--color-accent-action-hover);
	}

	.composer__footer button:disabled,
	.comment__actions button:disabled,
	.button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 3px;
		padding: 3px;
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
	}

	.filters button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		height: 30px;
		border-radius: var(--radius-sm);
		background: transparent;
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.filters button[aria-pressed='true'] {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.filters button span {
		font-size: 0.5625rem;
		color: var(--color-text-muted);
	}

	.comments-empty {
		padding: var(--space-4) var(--space-3);
		border: 1px dashed var(--color-border-subtle);
		border-radius: var(--radius-md);
		font-size: 0.75rem;
		text-align: center;
		color: var(--color-text-muted);
	}

	.comment-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.comment {
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.comment[data-status='resolved'] {
		opacity: 0.78;
	}

	.comment__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.comment__head > strong {
		overflow: hidden;
		font-size: 0.75rem;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-primary);
	}

	.comment__status {
		padding: 2px 6px;
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--color-accent) 15%, transparent);
		font-size: 0.5625rem;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--color-accent-bright);
	}

	.comment[data-status='resolved'] .comment__status {
		background: color-mix(in srgb, var(--color-success) 14%, transparent);
		color: var(--color-success);
	}

	.comment__body {
		font-size: 0.8125rem;
		line-height: 1.5;
		white-space: pre-wrap;
		color: var(--color-text-primary);
	}

	.comment__anchor {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: var(--space-2);
		border-left: 2px solid var(--color-accent-muted);
		background: color-mix(in srgb, var(--color-accent) 5%, transparent);
	}

	.comment__anchor strong {
		font-size: 0.625rem;
		font-weight: 500;
		color: var(--color-text-secondary);
	}

	.comment__anchor span {
		overflow: hidden;
		font-family: var(--font-mono);
		font-size: 0.625rem;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-muted);
	}

	.comment__meta {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.comment__actions {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.comment__actions button {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		background: transparent;
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.comment__actions button:hover {
		color: var(--color-accent-bright);
	}

	.comment__actions .comment__delete:hover {
		color: var(--color-danger);
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		font-size: 0.6875rem;
		line-height: 1.45;
		color: var(--color-text-secondary);
	}

	.confirm > div {
		display: flex;
		gap: var(--space-2);
	}

	.button {
		height: 30px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		font-size: 0.6875rem;
		color: var(--color-text-primary);
	}

	.button--danger {
		border-color: color-mix(in srgb, var(--color-danger) 45%, transparent);
		background: color-mix(in srgb, var(--color-danger) 16%, transparent);
		color: var(--color-danger);
	}

	.error {
		font-size: 0.6875rem;
		line-height: 1.45;
		color: var(--color-danger);
	}
</style>
