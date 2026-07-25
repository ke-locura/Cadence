<script lang="ts">
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
	}

	let { session, workspace }: Props = $props();

	function openScene(sceneId: string, headingElementId: string): void {
		if (workspace.writingMode === 'cards') {
			workspace.setActiveScene(sceneId);
			workspace.captureCursor(null, 0, sceneId);
			return;
		}
		session.scrollToScene(headingElementId);
	}
</script>

<div class="outline">
	{#if session.outline.length === 0}
		<p class="outline__empty">No scenes yet. Add a scene heading to build your outline.</p>
	{:else}
		<ol class="outline__list">
			{#each session.outline as scene (scene.sceneId)}
				<li>
					<button
						type="button"
						class="outline__item"
						class:is-active={(workspace.writingMode === 'cards'
							? workspace.activeSceneId
							: session.activeSceneId) === scene.sceneId}
						aria-current={(workspace.writingMode === 'cards'
							? workspace.activeSceneId
							: session.activeSceneId) === scene.sceneId
							? 'true'
							: undefined}
						onclick={() => openScene(scene.sceneId, scene.headingElementId)}
					>
						<span class="outline__num">{scene.number}</span>
						<span class="outline__heading">{scene.heading}</span>
						<span class="outline__page">p.{scene.page}</span>
					</button>
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.outline {
		padding: var(--space-3);
	}

	.outline__empty {
		padding: var(--space-4);
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.outline__list {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.outline__item {
		display: grid;
		grid-template-columns: 28px 1fr auto;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		min-height: 44px;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		text-align: left;
		background: transparent;
		border: 1px solid transparent;
	}

	.outline__item:hover {
		background: var(--color-surface-2);
	}

	.outline__item.is-active {
		background: color-mix(in srgb, var(--color-accent) 12%, transparent);
		border-color: var(--color-accent-muted);
	}

	.outline__num {
		font-size: 0.6875rem;
		font-weight: 600;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
	}

	.outline__heading {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-primary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-transform: uppercase;
		letter-spacing: -0.01em;
	}

	.outline__page {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
	}
</style>
