<script lang="ts">
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import type { StoryGraph } from '$lib/story/graph';
	import { STORY_ENTITY_KINDS, STORY_ENTITY_LABELS, type StoryRef } from '$lib/story/types';

	/**
	 * Find References, for a screenplay.
	 *
	 * The IDE idea, kept honest. These are the graph's real connections, not
	 * every line that happens to contain a word: a character's references are the
	 * scenes they speak in, the beats naming them, the props they carry and the
	 * dependencies they are an end of. A text search would return more rows and
	 * mean less.
	 */

	interface Props {
		graph: StoryGraph;
		target: StoryRef;
		onclose: () => void;
		onopen: (ref: StoryRef) => void;
		ongoto: (sceneId: string) => void;
	}

	let { graph, target, onclose, onopen, ongoto }: Props = $props();

	const subject = $derived(graph.resolve(target));
	const results = $derived(graph.references(target));

	// Grouped in the canonical kind order rather than in whatever order the graph
	// happened to walk, so the same object always lists its references the same
	// way. Empty kinds are dropped.
	const grouped = $derived(
		STORY_ENTITY_KINDS.map(
			(kind) => [kind, results.filter((node) => node.kind === kind)] as const
		).filter(([, nodes]) => nodes.length > 0)
	);

	function go(ref: StoryRef): void {
		onopen(ref);
		if (ref.kind === 'scene') ongoto(ref.id);
		onclose();
	}
</script>

<Dialog
	title={`References to ${subject?.title ?? target.id}`}
	description={`${results.length} ${results.length === 1 ? 'connection' : 'connections'} in this screenplay.`}
	{onclose}
	size="wide"
>
	{#if results.length === 0}
		<p class="empty">
			Nothing refers to this yet. References appear as you write scenes, attach beats and create
			dependencies.
		</p>
	{:else}
		<div class="groups">
			{#each grouped as [kind, nodes] (kind)}
				<section class="group">
					<h3>{STORY_ENTITY_LABELS[kind]} · {nodes.length}</h3>
					<ul>
						{#each nodes as node (`${node.ref.kind}:${node.ref.id}`)}
							<li>
								<button type="button" onclick={() => go(node.ref)}>
									<span class="title">{node.title}</span>
									<span class="sub">{node.subtitle}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	{/if}
</Dialog>

<style>
	.empty {
		max-width: 60ch;
		font-size: 0.875rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
		gap: var(--space-5);
	}

	h3 {
		margin-bottom: var(--space-2);
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	button {
		display: flex;
		flex-direction: column;
		gap: 1px;
		width: 100%;
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		background: transparent;
		text-align: left;
	}

	button:hover {
		background: var(--color-surface-2);
	}

	.title {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.sub {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}
</style>
