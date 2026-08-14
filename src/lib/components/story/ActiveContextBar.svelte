<script lang="ts">
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import type { StoryRef } from '$lib/story/types';
	import { formatSceneSeconds } from '$lib/story/pacing';

	/**
	 * The active context strip.
	 *
	 * One line above the page saying where the caret is, what is at that place,
	 * and which draft is being edited. Every item is a control: clicking the
	 * scene opens the scene, the location opens the location, the branch opens
	 * the branch switcher.
	 *
	 * It shows only what exists. A scene with no dependencies shows no dependency
	 * count, because a strip of zeroes is a strip of noise.
	 */

	interface Props {
		session: EditorSession;
		story: StoryState;
		sidecarOpen: boolean;
		onopen: (ref: StoryRef) => void;
		ontogglesidecar: () => void;
		onopenbranches: () => void;
		onopendependencies: () => void;
	}

	let {
		session,
		story,
		sidecarOpen,
		onopen,
		ontogglesidecar,
		onopenbranches,
		onopendependencies
	}: Props = $props();

	const scene = $derived(story.graph.scene(session.selection.sceneId));
	const facts = $derived(story.graph.sceneFacts(session.selection.sceneId));
	const dependencyCount = $derived(facts ? facts.incoming.length + facts.outgoing.length : 0);
	const setupCount = $derived(facts?.outgoing.filter((edge) => edge.kind === 'setup').length ?? 0);
	const payoffCount = $derived(facts?.incoming.filter((edge) => edge.kind === 'setup').length ?? 0);
</script>

<div class="bar" class:is-branch={session.onBranch}>
	{#if scene}
		<button
			type="button"
			class="bar__item bar__item--scene"
			onclick={() => onopen({ kind: 'scene', id: scene.id })}
		>
			<span class="bar__label">Scene {scene.number}</span>
			<span class="bar__value">{scene.heading}</span>
		</button>

		{#if scene.location}
			<button
				type="button"
				class="bar__item"
				onclick={() => onopen({ kind: 'location', id: scene.location ?? '' })}
			>
				<span class="bar__value bar__value--quiet">{scene.location}</span>
			</button>
		{/if}

		{#if facts?.pacing}
			<span class="bar__item bar__item--static">
				<span class="bar__value bar__value--quiet">
					{formatSceneSeconds(facts.pacing.seconds)}
				</span>
			</span>
		{/if}

		{#if dependencyCount > 0}
			<button type="button" class="bar__item bar__item--flag" onclick={onopendependencies}>
				<span class="bar__value">
					{#if setupCount > 0}{setupCount} setup{setupCount === 1 ? '' : 's'}{/if}
					{#if setupCount > 0 && payoffCount > 0}·{/if}
					{#if payoffCount > 0}{payoffCount} payoff{payoffCount === 1 ? '' : 's'}{/if}
					{#if setupCount === 0 && payoffCount === 0}
						{dependencyCount} link{dependencyCount === 1 ? '' : 's'}
					{/if}
				</span>
			</button>
		{/if}

		{#if facts && facts.unresolvedNotes > 0}
			<span class="bar__item bar__item--static">
				<span class="bar__value bar__value--warn">{facts.unresolvedNotes} unresolved</span>
			</span>
		{/if}
	{:else}
		<span class="bar__item bar__item--static">
			<span class="bar__value bar__value--quiet">No scene at the cursor</span>
		</span>
	{/if}

	<div class="bar__right">
		<button type="button" class="bar__branch" onclick={onopenbranches}>
			<GitBranch size={12} aria-hidden="true" />
			<span>{session.sourceLabel}</span>
		</button>
		<button type="button" class="bar__toggle" aria-pressed={sidecarOpen} onclick={ontogglesidecar}>
			<PanelRight size={13} aria-hidden="true" />
			<span class="bar__toggle-text">Context</span>
		</button>
	</div>
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		padding: 0 var(--space-3);
		height: 30px;
		border-bottom: 1px solid var(--color-border-subtle);
		background: color-mix(in srgb, var(--color-surface-1) 70%, transparent);
		overflow-x: auto;
		scrollbar-width: none;
	}

	/* A branch is not a subtle state. The strip carries the accent edge so the
	   writer cannot mistake an experiment for the main draft. */
	.bar.is-branch {
		border-bottom-color: color-mix(in srgb, var(--color-warning) 55%, transparent);
		box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--color-warning) 32%, transparent);
	}

	.bar__item {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-2);
		flex: none;
		padding: 2px var(--space-2);
		border-radius: var(--radius-sm);
		background: transparent;
		white-space: nowrap;
	}

	.bar__item:not(.bar__item--static):hover {
		background: var(--color-surface-2);
	}

	.bar__label {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.bar__value {
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
		max-width: 34ch;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.bar__value--quiet {
		color: var(--color-text-muted);
	}

	.bar__value--warn {
		color: var(--color-warning);
	}

	.bar__item--flag .bar__value {
		color: var(--color-accent);
	}

	.bar__right {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin-left: auto;
		flex: none;
	}

	.bar__branch,
	.bar__toggle {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px var(--space-2);
		border-radius: var(--radius-full);
		background: transparent;
		font-size: 0.625rem;
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.bar__branch:hover,
	.bar__toggle:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.bar.is-branch .bar__branch {
		color: var(--color-warning);
	}

	.bar__toggle[aria-pressed='true'] {
		color: var(--color-accent);
	}

	@media (max-width: 720px) {
		.bar__toggle-text {
			display: none;
		}
	}
</style>
