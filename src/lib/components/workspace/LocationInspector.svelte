<script lang="ts">
	import type { LocationUsage } from '$lib/screenplay';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';

	interface Props {
		session: EditorSession;
	}

	let { session }: Props = $props();

	const USAGE_LABELS: Record<LocationUsage, string> = {
		interior: 'Interior',
		exterior: 'Exterior',
		both: 'Interior / Exterior',
		unknown: 'Unspecified'
	};

	function relatedScenes(sceneIds: string[]): number[] {
		return sceneIds
			.map((id) => session.scenes.find((scene) => scene.id === id)?.number)
			.filter((value): value is number => typeof value === 'number');
	}
</script>

<div class="locs">
	{#if session.locations.length === 0}
		<p class="locs__empty">No locations yet. Locations come from your scene headings.</p>
	{:else}
		<ul class="locs__list">
			{#each session.locations as location (location.name)}
				<li class="locs__item">
					<div class="locs__head">
						<h3 class="locs__name">{location.name}</h3>
						<span class="locs__count"
							>{location.sceneCount} scene{location.sceneCount === 1 ? '' : 's'}</span
						>
					</div>
					<p class="locs__meta">
						{USAGE_LABELS[location.usage]}
						<span class="locs__scenes"
							>· Scenes {relatedScenes(location.sceneIds).join(', ') || 'None'}</span
						>
					</p>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.locs {
		padding: var(--space-3);
	}

	.locs__empty {
		padding: var(--space-3);
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.locs__list {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.locs__item {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.locs__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.locs__name {
		font-size: 0.875rem;
		font-weight: 600;
		font-family: var(--font-mono);
		text-transform: uppercase;
	}

	.locs__count {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.locs__meta {
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.locs__scenes {
		color: var(--color-text-secondary);
	}
</style>
