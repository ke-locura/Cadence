<script lang="ts">
	import type { EditorSession } from '$lib/stores/editor-store.svelte';

	interface Props {
		session: EditorSession;
	}

	let { session }: Props = $props();

	function sceneNumberFor(sceneId: string | null): string {
		if (!sceneId) return 'Not set';
		const scene = session.scenes.find((candidate) => candidate.id === sceneId);
		return scene ? `Scene ${scene.number}` : 'Not set';
	}
</script>

<div class="chars">
	{#if session.characters.length === 0}
		<p class="chars__empty">No characters yet. Add a character cue to build your cast.</p>
	{:else}
		<ul class="chars__list">
			{#each session.characters as character (character.name)}
				<li class="chars__item">
					<div class="chars__head">
						<h3 class="chars__name">{character.name}</h3>
						<span class="chars__count">{character.count} cue{character.count === 1 ? '' : 's'}</span
						>
					</div>
					<p class="chars__meta">
						First appears: {sceneNumberFor(character.firstSceneId)}
						{#if character.extensions.length > 0}
							<span class="chars__aliases">· Also: {character.extensions.join(', ')}</span>
						{/if}
					</p>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.chars {
		padding: var(--space-3);
	}

	.chars__empty {
		padding: var(--space-3);
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.chars__list {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.chars__item {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.chars__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.chars__name {
		font-size: 0.875rem;
		font-weight: 600;
		font-family: var(--font-mono);
		text-transform: uppercase;
	}

	.chars__count {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.chars__meta {
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.chars__aliases {
		color: var(--color-text-secondary);
	}
</style>
