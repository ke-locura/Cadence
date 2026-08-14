<script lang="ts">
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { storyRepo } from '$lib/db';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import type { StoryRef } from '$lib/story/types';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	/**
	 * Semantic rename.
	 *
	 * Not find-and-replace. A character rename rewrites character cues and the
	 * graph's canonical references to that character; it does not touch an action
	 * line that happens to contain the word, because Cadence cannot tell whether
	 * that word means the character. Showing the writer exactly what will move -
	 * and being explicit about what will not - is what separates a rename from a
	 * blunt instrument that silently mangles prose.
	 *
	 * The screenplay and the graph move together: the document edit and the graph
	 * transaction both run before the dialog reports success.
	 */

	interface Props {
		session: EditorSession;
		story: StoryState;
		target: StoryRef;
		onclose: () => void;
	}

	let { session, story, target, onclose }: Props = $props();

	const graph = $derived(story.graph);
	const subject = $derived(graph.resolve(target));

	let next = $state('');
	let busy = $state(false);
	let errorMessage = $state<string | null>(null);
	let done = $state<string | null>(null);

	// Seeded from the subject rather than initialised from it, so that reopening
	// the dialog on a different object starts from that object's name.
	let seeded = $state<string | null>(null);
	$effect(() => {
		const key = `${target.kind}:${target.id}`;
		if (seeded === key) return;
		seeded = key;
		next = target.id;
	});

	/** How many places the screenplay itself would change. Counted, not guessed. */
	const scriptCount = $derived.by(() => {
		if (target.kind === 'character') {
			return graph.document.elements.filter(
				(element) =>
					element.type === 'character' &&
					element.metadata.name.trim().toUpperCase() === target.id.toUpperCase()
			).length;
		}
		if (target.kind === 'location') {
			return graph.scenes.filter(
				(scene) => (scene.location ?? '').toUpperCase() === target.id.toUpperCase()
			).length;
		}
		return 0;
	});

	const graphCount = $derived(
		graph.dependencies.filter(
			(dependency) =>
				(dependency.source.kind === target.kind && dependency.source.id === target.id) ||
				(dependency.target.kind === target.kind && dependency.target.id === target.id)
		).length +
			graph.lore.filter(
				(fact) => fact.subject.kind === target.kind && fact.subject.id === target.id
			).length +
			graph.sceneStates.filter(
				(fact) => fact.subject.kind === target.kind && fact.subject.id === target.id
			).length +
			(target.kind === 'character'
				? graph.props.filter((prop) => prop.owner === target.id).length
				: 0)
	);

	const trimmed = $derived(next.trim().toUpperCase());
	const valid = $derived(trimmed.length > 0 && trimmed !== target.id.toUpperCase());

	async function apply(): Promise<void> {
		if (!valid || busy) return;
		busy = true;
		errorMessage = null;
		try {
			const renamed =
				target.kind === 'character'
					? session.renameCharacter(target.id, trimmed)
					: session.renameLocation(target.id, trimmed);

			const moved = await storyRepo.applyRename(story.projectId, target, trimmed);
			await story.load();
			story.flushDocument(session.document);
			story.select({ kind: target.kind, id: trimmed });

			done = `Renamed in ${renamed} ${renamed === 1 ? 'place' : 'places'} in the screenplay and ${moved} ${moved === 1 ? 'reference' : 'references'} in the story graph.`;
		} catch (error) {
			logInternalError('story-write', error);
			errorMessage = storageFailureMessage(error, 'The rename could not be completed.');
		} finally {
			busy = false;
		}
	}
</script>

<Dialog
	title={`Rename ${subject?.title ?? target.id}`}
	description="Canonical references move. Prose is left exactly as you wrote it."
	{onclose}
>
	{#if done}
		<p class="done">{done}</p>
	{:else}
		<label class="field">
			<span>New name</span>
			<input
				type="text"
				bind:value={next}
				data-dialog-initial-focus
				maxlength="120"
				spellcheck="false"
			/>
		</label>

		<div class="preview">
			<h3>What will change</h3>
			<ul>
				<li>
					<strong>{scriptCount}</strong>
					{target.kind === 'character'
						? `character ${scriptCount === 1 ? 'cue' : 'cues'} in the screenplay`
						: `scene ${scriptCount === 1 ? 'heading' : 'headings'} in the screenplay`}
				</li>
				<li>
					<strong>{graphCount}</strong>
					{graphCount === 1 ? 'reference' : 'references'} in the story graph
				</li>
			</ul>
			<p class="preview__note">
				Action, dialogue and notes are not touched. Cadence cannot tell which mentions of “{target.id}”
				in your prose mean this {target.kind}, so it does not guess.
			</p>
		</div>

		{#if errorMessage}
			<p class="error" role="alert">{errorMessage}</p>
		{/if}
	{/if}

	{#snippet footer()}
		{#if done}
			<button type="button" class="primary" onclick={onclose}>Done</button>
		{:else}
			<button type="button" class="secondary" onclick={onclose}>Cancel</button>
			<button type="button" class="primary" disabled={!valid || busy} onclick={() => void apply()}>
				Rename
			</button>
		{/if}
	{/snippet}
</Dialog>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin-bottom: var(--space-4);
	}

	.field span {
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.field input {
		height: 38px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-family: var(--font-mono);
		font-size: 0.875rem;
		text-transform: uppercase;
	}

	.preview {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.preview h3 {
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.preview ul {
		margin: var(--space-2) 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
	}

	.preview strong {
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.preview__note {
		max-width: 60ch;
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.error {
		margin-top: var(--space-3);
		font-size: 0.8125rem;
		color: var(--color-danger);
	}

	.done {
		font-size: 0.875rem;
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.primary,
	.secondary {
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-md);
		font-size: 0.875rem;
	}

	.primary {
		background: var(--color-accent-action);
		color: #fff;
	}

	.primary:disabled {
		opacity: 0.45;
	}

	.secondary {
		border: 1px solid var(--color-border-default);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}
</style>
