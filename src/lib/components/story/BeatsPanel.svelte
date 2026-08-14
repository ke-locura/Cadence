<script lang="ts">
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import { BEAT_STATUSES, BEAT_STATUS_LABELS, type BeatStatus } from '$lib/beats/types';
	import type { StoryRef } from '$lib/story/types';

	/**
	 * Beats, beside the page.
	 *
	 * The desk is where beats are developed; this is where they are used. It shows
	 * the beats belonging to the scene the caret is in, and offers the ones that
	 * have not been written yet, so a writer arriving at a blank scene can pull
	 * the idea they had for it into view without leaving the screenplay.
	 *
	 * Linking a beat to a scene is a reference, never ownership. Cutting the scene
	 * later leaves the beat exactly where it is.
	 */

	interface Props {
		session: EditorSession;
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
	}

	let { session, story, ongoto, onopen }: Props = $props();

	const graph = $derived(story.graph);
	const sceneId = $derived(session.selection.sceneId);
	const scene = $derived(graph.scene(sceneId));
	const facts = $derived(graph.sceneFacts(sceneId));

	const unlinked = $derived(graph.beats.filter((beat) => beat.sceneId === null));
	const orphaned = $derived(
		graph.beats.filter((beat) => beat.sceneId !== null && graph.scene(beat.sceneId) === null)
	);

	let title = $state('');
	let busy = $state(false);

	async function add(): Promise<void> {
		const trimmed = title.trim();
		if (trimmed.length === 0 || busy) return;
		busy = true;
		try {
			await story.addBeat(trimmed, sceneId);
			title = '';
		} finally {
			busy = false;
		}
	}
</script>

<div class="beats">
	<section class="block">
		<h3>{scene ? `Scene ${scene.number}` : 'No scene at the cursor'}</h3>
		{#if facts && facts.beats.length > 0}
			<ul class="list">
				{#each facts.beats as beat (beat.id)}
					<li class="beat">
						<button
							type="button"
							class="beat__title"
							onclick={() => onopen({ kind: 'beat', id: beat.id })}
						>
							{beat.title}
						</button>
						<div class="beat__row">
							<select
								aria-label="Beat status"
								value={beat.status}
								onchange={(event) =>
									void story.updateBeat(beat.id, {
										status: event.currentTarget.value as BeatStatus
									})}
							>
								{#each BEAT_STATUSES as status (status)}
									<option value={status}>{BEAT_STATUS_LABELS[status]}</option>
								{/each}
							</select>
							<button
								type="button"
								class="beat__unlink"
								onclick={() => void story.linkBeat(beat.id, null)}
							>
								Unlink
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">No beats on this scene yet.</p>
		{/if}

		<form
			class="add"
			onsubmit={(event) => {
				event.preventDefault();
				void add();
			}}
		>
			<input
				type="text"
				bind:value={title}
				placeholder={scene ? 'A beat for this scene' : 'A beat'}
				maxlength="200"
			/>
			<button type="submit" disabled={title.trim().length === 0 || busy}>Add</button>
		</form>
	</section>

	{#if unlinked.length > 0}
		<section class="block">
			<h3>Not yet written · {unlinked.length}</h3>
			<ul class="list">
				{#each unlinked as beat (beat.id)}
					<li class="beat">
						<button
							type="button"
							class="beat__title"
							onclick={() => onopen({ kind: 'beat', id: beat.id })}
						>
							{beat.title}
						</button>
						{#if sceneId}
							<button
								type="button"
								class="beat__link"
								onclick={() => void story.linkBeat(beat.id, sceneId)}
							>
								Link to this scene
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if orphaned.length > 0}
		<section class="block">
			<h3>Scene removed · {orphaned.length}</h3>
			<p class="empty">The scene each of these became has been cut. The idea is still here.</p>
			<ul class="list">
				{#each orphaned as beat (beat.id)}
					<li class="beat">
						<button
							type="button"
							class="beat__title"
							onclick={() => onopen({ kind: 'beat', id: beat.id })}
						>
							{beat.title}
						</button>
						{#if sceneId}
							<button
								type="button"
								class="beat__link"
								onclick={() => void story.linkBeat(beat.id, sceneId)}
							>
								Relink here
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if graph.scenes.length > 0}
		<button type="button" class="jump" onclick={() => scene && ongoto(scene.id)} disabled={!scene}>
			Back to the scene
		</button>
	{/if}
</div>

<style>
	.beats {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-4);
	}

	h3 {
		margin-bottom: var(--space-2);
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.empty {
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.beat {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-left: 2px solid color-mix(in srgb, var(--color-paper) 24%, transparent);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
	}

	.beat__title {
		font-size: 0.8125rem;
		line-height: 1.4;
		color: var(--color-text-primary);
		background: transparent;
		text-align: left;
	}

	.beat__title:hover {
		color: var(--color-accent);
	}

	.beat__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.beat select {
		height: 26px;
		padding: 0 var(--space-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
		font-size: 0.625rem;
	}

	.beat__unlink,
	.beat__link {
		font-size: 0.625rem;
		color: var(--color-text-muted);
		background: transparent;
		text-align: left;
	}

	.beat__link:hover {
		color: var(--color-accent);
	}

	.beat__unlink:hover {
		color: var(--color-danger);
	}

	.add {
		display: flex;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}

	.add input {
		flex: 1;
		min-width: 0;
		height: 32px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.add button {
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.75rem;
	}

	.add button:disabled {
		opacity: 0.45;
	}

	.jump {
		align-self: flex-start;
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.jump:disabled {
		opacity: 0.4;
	}
</style>
