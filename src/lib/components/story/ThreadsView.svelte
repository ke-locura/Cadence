<script lang="ts">
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import { BEAT_STATUS_LABELS } from '$lib/beats/types';
	import type { StoryRef } from '$lib/story/types';

	/**
	 * Story threads, as a map.
	 *
	 * A thread is the thing a screenplay is following across its scenes, and until
	 * now it has been a field on a beat. Here it becomes something you can look
	 * at: the beats on it, the scenes those beats became, and the characters
	 * carrying it - laid out in document order so the shape of the thread across
	 * the script is visible.
	 *
	 * A thread with nothing on it is shown, not hidden. That it is empty is the
	 * most useful thing the map can tell the writer about it.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
	}

	let { story, ongoto, onopen }: Props = $props();

	const graph = $derived(story.graph);
	let title = $state('');
	let busy = $state(false);
	let selectedId = $state<string | null>(null);

	interface ThreadRow {
		id: string;
		title: string;
		description: string;
		beats: Array<{
			id: string;
			title: string;
			status: string;
			sceneId: string | null;
			sceneNumber: number | null;
			heading: string | null;
		}>;
		characters: string[];
		sceneCount: number;
	}

	const rows = $derived<ThreadRow[]>(
		graph.threads.map((thread) => {
			const beats = graph.beats
				.filter((beat) => beat.threadIds.includes(thread.id))
				.map((beat) => {
					const scene = beat.sceneId ? graph.scene(beat.sceneId) : null;
					return {
						id: beat.id,
						title: beat.title,
						status: BEAT_STATUS_LABELS[beat.status],
						sceneId: beat.sceneId,
						sceneNumber: scene?.number ?? null,
						heading: scene?.heading ?? null
					};
				})
				// Written beats sort by where they land in the screenplay; unwritten
				// ones fall to the end, because they have no position yet.
				.sort((a, b) => (a.sceneNumber ?? Infinity) - (b.sceneNumber ?? Infinity));

			// Every character in every scene the thread runs through, de-duplicated
			// in first-appearance order.
			const characters = [
				...new Set(
					beats.flatMap((beat) =>
						beat.sceneId ? (graph.scene(beat.sceneId)?.characters ?? []) : []
					)
				)
			];

			return {
				id: thread.id,
				title: thread.title,
				description: thread.description,
				beats,
				characters,
				sceneCount: beats.filter((beat) => beat.sceneNumber !== null).length
			};
		})
	);

	const selected = $derived(rows.find((row) => row.id === selectedId) ?? rows[0] ?? null);

	/** Unwritten beats, so a thread can be built out of what already exists. */
	const attachable = $derived(
		selected ? graph.beats.filter((beat) => !beat.threadIds.includes(selected.id)) : []
	);

	async function create(): Promise<void> {
		const trimmed = title.trim();
		if (trimmed.length === 0 || busy) return;
		busy = true;
		try {
			const thread = await story.addThread(trimmed);
			if (thread) {
				title = '';
				selectedId = thread.id;
			}
		} finally {
			busy = false;
		}
	}

	async function attach(beatId: string): Promise<void> {
		if (!selected) return;
		const beat = graph.beat(beatId);
		if (!beat) return;
		await story.updateBeat(beatId, { threadIds: [...beat.threadIds, selected.id] });
	}

	async function detach(beatId: string): Promise<void> {
		if (!selected) return;
		const beat = graph.beat(beatId);
		if (!beat) return;
		await story.updateBeat(beatId, {
			threadIds: beat.threadIds.filter((id) => id !== selected.id)
		});
	}
</script>

<div class="threads">
	<section class="list" aria-label="Story threads">
		<h3>Threads</h3>
		{#if rows.length === 0}
			<p class="empty">
				A thread is something the screenplay is following - a conspiracy, a romance, a lie that
				keeps getting bigger. Name one, then attach the beats that carry it.
			</p>
		{:else}
			<ul class="thread-list">
				{#each rows as row (row.id)}
					<li>
						<button
							type="button"
							class="thread"
							class:is-active={selected?.id === row.id}
							onclick={() => (selectedId = row.id)}
						>
							<span class="thread__title">{row.title}</span>
							<span class="thread__meta">
								{row.beats.length}
								{row.beats.length === 1 ? 'beat' : 'beats'} · {row.sceneCount} in script
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		<form
			class="new"
			onsubmit={(event) => {
				event.preventDefault();
				void create();
			}}
		>
			<label>
				<span>New thread</span>
				<input type="text" bind:value={title} placeholder="The conspiracy" maxlength="120" />
			</label>
			<button type="submit" disabled={title.trim().length === 0 || busy}>Add</button>
		</form>
	</section>

	<section class="map" aria-label="Thread map">
		{#if !selected}
			<p class="empty">Select a thread to see where it runs.</p>
		{:else}
			<header class="map__head">
				<h2>{selected.title}</h2>
				{#if selected.description}<p>{selected.description}</p>{/if}
				<div class="map__chips">
					{#each selected.characters as name (name)}
						<button
							type="button"
							class="chip"
							onclick={() => onopen({ kind: 'character', id: name })}
						>
							{name}
						</button>
					{/each}
				</div>
			</header>

			{#if selected.beats.length === 0}
				<p class="empty">Nothing is on this thread yet.</p>
			{:else}
				<!-- A spine down the left, so the thread reads as one line running
				     through the screenplay rather than as a list of unrelated rows. -->
				<ol class="spine">
					{#each selected.beats as beat (beat.id)}
						<li class="node" class:is-unwritten={beat.sceneNumber === null}>
							<span class="node__dot" aria-hidden="true"></span>
							<div class="node__body">
								<button
									type="button"
									class="node__title"
									onclick={() => onopen({ kind: 'beat', id: beat.id })}
								>
									{beat.title}
								</button>
								<div class="node__meta">
									{#if beat.sceneId && beat.sceneNumber !== null}
										<button
											type="button"
											class="node__scene"
											onclick={() => {
												onopen({ kind: 'scene', id: beat.sceneId ?? '' });
												ongoto(beat.sceneId ?? '');
											}}
										>
											Scene {beat.sceneNumber} · {beat.heading}
										</button>
									{:else if beat.sceneId}
										<span class="node__gone">Scene removed</span>
									{:else}
										<span class="node__gone">Not yet written</span>
									{/if}
									<span class="node__status">{beat.status}</span>
									<button type="button" class="node__detach" onclick={() => void detach(beat.id)}>
										Remove from thread
									</button>
								</div>
							</div>
						</li>
					{/each}
				</ol>
			{/if}

			{#if attachable.length > 0}
				<div class="attach">
					<label>
						<span>Add a beat to this thread</span>
						<select
							onchange={(event) => {
								const value = event.currentTarget.value;
								event.currentTarget.value = '';
								if (value) void attach(value);
							}}
						>
							<option value="">Choose a beat…</option>
							{#each attachable as beat (beat.id)}
								<option value={beat.id}>{beat.title}</option>
							{/each}
						</select>
					</label>
				</div>
			{/if}
		{/if}
	</section>
</div>

<style>
	.threads {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
		padding: var(--space-5);
	}

	h3 {
		margin-bottom: var(--space-3);
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.empty {
		max-width: 60ch;
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.thread-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin-bottom: var(--space-4);
	}

	.thread {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		text-align: left;
	}

	.thread.is-active {
		border-color: var(--color-accent);
	}

	.thread__title {
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.thread__meta {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.new {
		display: flex;
		align-items: flex-end;
		gap: var(--space-2);
	}

	.new label {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.new span,
	.attach span {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.new input,
	.attach select {
		height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.new button {
		height: 34px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.75rem;
	}

	.new button:disabled {
		opacity: 0.45;
	}

	.map__head h2 {
		font-size: 1.125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.map__head p {
		max-width: 66ch;
		margin-top: var(--space-1);
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.map__chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: var(--space-3) 0 var(--space-5);
	}

	.chip {
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.chip:hover {
		border-color: var(--color-accent);
	}

	.spine {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-left: var(--space-5);
	}

	.spine::before {
		content: '';
		position: absolute;
		left: 5px;
		top: 6px;
		bottom: 6px;
		width: 1px;
		background: linear-gradient(
			to bottom,
			var(--color-accent),
			color-mix(in srgb, var(--color-accent) 20%, transparent)
		);
	}

	.node {
		position: relative;
	}

	.node__dot {
		position: absolute;
		left: calc(-1 * var(--space-5) + 1px);
		top: 5px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--color-accent);
		box-shadow: 0 0 0 3px var(--color-background);
	}

	.node.is-unwritten .node__dot {
		background: var(--color-surface-4);
		border: 1px solid var(--color-border-strong);
	}

	.node__title {
		font-size: 0.875rem;
		color: var(--color-text-primary);
		background: transparent;
		text-align: left;
	}

	.node__title:hover {
		color: var(--color-accent);
	}

	.node__meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-top: 2px;
	}

	.node__scene {
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
		background: transparent;
	}

	.node__scene:hover {
		color: var(--color-accent);
	}

	.node__gone,
	.node__status {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.node__detach {
		font-size: 0.625rem;
		color: var(--color-text-muted);
		background: transparent;
	}

	.node__detach:hover {
		color: var(--color-danger);
	}

	.attach {
		margin-top: var(--space-6);
		padding-top: var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
	}

	.attach label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-width: 340px;
	}

	@media (min-width: 1000px) {
		.threads {
			grid-template-columns: 300px minmax(0, 1fr);
		}
	}
</style>
