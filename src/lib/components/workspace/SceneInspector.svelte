<script lang="ts">
	import { SCENE_STATUSES, type SceneStatus } from '$lib/screenplay';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';

	interface Props {
		session: EditorSession;
	}

	let { session }: Props = $props();

	const scene = $derived(
		session.scenes.find((candidate) => candidate.id === session.activeSceneId) ?? session.scenes[0]
	);

	const STATUS_LABELS: Record<SceneStatus, string> = {
		draft: 'Draft',
		complete: 'Complete',
		removed: 'Removed'
	};
</script>

<div class="scene">
	{#if !scene}
		<p class="scene__empty">Place the cursor in a scene, or add a scene heading, to inspect it.</p>
	{:else}
		<dl class="scene__meta">
			<div class="scene__row">
				<dt>Heading</dt>
				<dd class="scene__heading">{scene.heading}</dd>
			</div>
			<div class="scene__row scene__row--split">
				<div>
					<dt>Location</dt>
					<dd>{scene.location ?? 'Not set'}</dd>
				</div>
				<div>
					<dt>Time of day</dt>
					<dd>{scene.timeOfDay ?? 'Not set'}</dd>
				</div>
			</div>
		</dl>

		<label class="scene__field">
			<span>Scene number</span>
			<input
				type="text"
				value={scene.sceneNumber ?? ''}
				placeholder={String(scene.number)}
				onchange={(event) =>
					session.updateSceneMeta(scene.headingElementId, {
						sceneNumber: event.currentTarget.value.trim() || null
					})}
			/>
		</label>

		<label class="scene__field">
			<span>Status</span>
			<select
				value={scene.status}
				onchange={(event) =>
					session.updateSceneMeta(scene.headingElementId, {
						status: event.currentTarget.value as SceneStatus
					})}
			>
				{#each SCENE_STATUSES as status (status)}
					<option value={status}>{STATUS_LABELS[status]}</option>
				{/each}
			</select>
		</label>

		<label class="scene__field">
			<span>Summary</span>
			<textarea
				rows="3"
				value={scene.summary ?? ''}
				placeholder="What happens in this scene?"
				onchange={(event) =>
					session.updateSceneMeta(scene.headingElementId, {
						summary: event.currentTarget.value.trim() || null
					})}></textarea>
		</label>

		<div class="scene__field">
			<span class="scene__label">Characters present</span>
			{#if scene.characters.length === 0}
				<p class="scene__none">No character cues in this scene yet.</p>
			{:else}
				<ul class="scene__chips">
					{#each scene.characters as name (name)}
						<li class="scene__chip">{name}</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.scene {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-4);
	}

	.scene__empty {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.scene__meta {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.scene__row--split {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
	}

	.scene dt {
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
		margin-bottom: 3px;
	}

	.scene dd {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.scene__heading {
		font-family: var(--font-mono);
		text-transform: uppercase;
	}

	.scene__field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.scene__field > span,
	.scene__label {
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.scene__field input,
	.scene__field select,
	.scene__field textarea {
		width: 100%;
		padding: var(--space-2) var(--space-3);
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
		font-family: inherit;
		resize: vertical;
	}

	.scene__field input:focus-visible,
	.scene__field select:focus-visible,
	.scene__field textarea:focus-visible {
		border-color: var(--color-accent);
	}

	.scene__none {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.scene__chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.scene__chip {
		padding: 3px var(--space-2);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-subtle);
		font-size: 0.75rem;
		font-family: var(--font-mono);
		color: var(--color-text-secondary);
	}
</style>
