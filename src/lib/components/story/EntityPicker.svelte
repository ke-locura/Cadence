<script lang="ts">
	import type { StoryGraph } from '$lib/story/graph';
	import type { StoryEntityKind, StoryRef } from '$lib/story/types';

	/**
	 * Choose anything in the story graph.
	 *
	 * One control for every kind of object, grouped by kind, so creating a
	 * dependency between a scene and a prop is the same gesture as one between
	 * two scenes. The value is encoded as `kind:id` because that is exactly what
	 * a `StoryRef` is, and round-tripping through a single string keeps the
	 * native select honest about what it holds.
	 */

	interface Props {
		graph: StoryGraph;
		value: StoryRef | null;
		label: string;
		/** Restrict to certain kinds when the caller only accepts some. */
		kinds?: readonly StoryEntityKind[];
		placeholder?: string;
		onchange: (ref: StoryRef | null) => void;
	}

	let {
		graph,
		value,
		label,
		kinds = ['scene', 'character', 'location', 'prop', 'beat', 'thread'],
		placeholder = 'Choose…',
		onchange
	}: Props = $props();

	interface Option {
		key: string;
		title: string;
	}

	const groups = $derived.by(() => {
		const result: Array<{ kind: StoryEntityKind; label: string; options: Option[] }> = [];
		if (kinds.includes('scene')) {
			result.push({
				kind: 'scene',
				label: 'Scenes',
				options: graph.scenes.map((scene) => ({
					key: `scene:${scene.id}`,
					title: `${scene.number}. ${scene.heading}`
				}))
			});
		}
		if (kinds.includes('character')) {
			result.push({
				kind: 'character',
				label: 'Characters',
				options: graph.characters.map((character) => ({
					key: `character:${character.name}`,
					title: character.name
				}))
			});
		}
		if (kinds.includes('location')) {
			result.push({
				kind: 'location',
				label: 'Locations',
				options: graph.locations.map((location) => ({
					key: `location:${location.name}`,
					title: location.name
				}))
			});
		}
		if (kinds.includes('prop')) {
			result.push({
				kind: 'prop',
				label: 'Props',
				options: graph.props.map((prop) => ({ key: `prop:${prop.id}`, title: prop.name }))
			});
		}
		if (kinds.includes('beat')) {
			result.push({
				kind: 'beat',
				label: 'Beats',
				options: graph.beats.map((beat) => ({ key: `beat:${beat.id}`, title: beat.title }))
			});
		}
		if (kinds.includes('thread')) {
			result.push({
				kind: 'thread',
				label: 'Threads',
				options: graph.threads.map((thread) => ({
					key: `thread:${thread.id}`,
					title: thread.title
				}))
			});
		}
		return result.filter((group) => group.options.length > 0);
	});

	const current = $derived(value ? `${value.kind}:${value.id}` : '');

	function handle(raw: string): void {
		if (!raw) {
			onchange(null);
			return;
		}
		const separator = raw.indexOf(':');
		onchange({
			kind: raw.slice(0, separator) as StoryEntityKind,
			id: raw.slice(separator + 1)
		});
	}
</script>

<label class="picker">
	<span class="picker__label">{label}</span>
	<select value={current} onchange={(event) => handle(event.currentTarget.value)}>
		<option value="">{placeholder}</option>
		{#each groups as group (group.kind)}
			<optgroup label={group.label}>
				{#each group.options as option (option.key)}
					<option value={option.key}>{option.title}</option>
				{/each}
			</optgroup>
		{/each}
	</select>
</label>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.picker__label {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	select {
		width: 100%;
		height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.75rem;
	}

	select:focus-visible {
		border-color: var(--color-accent);
	}
</style>
