<script lang="ts">
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import { formatTimecode } from '$lib/story/pacing';
	import type { StoryRef } from '$lib/story/types';

	/**
	 * Character arcs and relationships, along the screenplay.
	 *
	 * Every point on these timelines is a measurable fact: a scene the character
	 * speaks in, a scene two characters share, a beat the writer attached. There
	 * is no inferred turning point and no psychological reading, because those
	 * would be the software inventing the story.
	 *
	 * Turning points are the writer's to mark. A beat linked to a scene appears
	 * on the arc as the annotation it is - the writer said this moment matters,
	 * and Cadence is repeating it back at the right place, not deciding it.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
	}

	let { story, ongoto, onopen }: Props = $props();

	const graph = $derived(story.graph);
	const cast = $derived([...graph.characters].sort((a, b) => b.dialogueCount - a.dialogueCount));

	let primary = $state<string>('');
	let secondary = $state<string>('');

	const activePrimary = $derived(primary || cast[0]?.name || '');
	const facts = $derived(activePrimary ? graph.characterFacts(activePrimary) : null);
	const otherFacts = $derived(secondary ? graph.characterFacts(secondary) : null);

	interface Point {
		sceneId: string;
		number: number;
		heading: string;
		elapsed: number;
		shared: boolean;
		beats: Array<{ id: string; title: string }>;
	}

	const arc = $derived.by((): Point[] => {
		if (!facts) return [];
		const shared = new Set(otherFacts?.sceneIds ?? []);
		return facts.sceneIds.flatMap((sceneId) => {
			const scene = graph.scene(sceneId);
			if (!scene) return [];
			const pacing = graph.pacingScenes.find((entry) => entry.sceneId === sceneId);
			return [
				{
					sceneId,
					number: scene.number,
					heading: scene.heading,
					elapsed: pacing ? pacing.elapsedSeconds - pacing.seconds : 0,
					shared: shared.has(sceneId),
					beats: graph.beats
						.filter((beat) => beat.sceneId === sceneId)
						.map((beat) => ({ id: beat.id, title: beat.title }))
				}
			];
		});
	});

	const sharedScenes = $derived(arc.filter((point) => point.shared));
	const totalSeconds = $derived(story.pacing.totalSeconds || 1);

	function positionOf(elapsed: number): number {
		return Math.min(100, Math.max(0, (elapsed / totalSeconds) * 100));
	}
</script>

<div class="timeline">
	<header class="pickers">
		<label>
			<span>Character</span>
			<select bind:value={primary}>
				{#each cast as character (character.name)}
					<option value={character.name}>{character.name}</option>
				{/each}
			</select>
		</label>
		<label>
			<span>Compare with</span>
			<select bind:value={secondary}>
				<option value="">Nobody</option>
				{#each cast.filter((entry) => entry.name !== activePrimary) as character (character.name)}
					<option value={character.name}>{character.name}</option>
				{/each}
			</select>
		</label>
	</header>

	{#if !facts || arc.length === 0}
		<p class="empty">
			{cast.length === 0
				? 'Write a character cue and this timeline will follow them through the screenplay.'
				: `${activePrimary} does not appear in any scene yet.`}
		</p>
	{:else}
		<section class="stats">
			<div><span>{facts.sceneIds.length}</span><small>Scenes</small></div>
			<div><span>{facts.dialogueCount}</span><small>Speeches</small></div>
			<div><span>{facts.words}</span><small>Words spoken</small></div>
			<div><span>{facts.aloneSceneIds.length}</span><small>Alone</small></div>
			{#if otherFacts}
				<div><span>{sharedScenes.length}</span><small>With {otherFacts.name}</small></div>
			{/if}
		</section>

		<!-- The strip is the whole screenplay by runtime; each mark is where this
		     character actually is in it. -->
		<section class="strip" aria-label="Appearances across the screenplay">
			<div class="strip__track">
				{#each arc as point (point.sceneId)}
					<button
						type="button"
						class="strip__mark"
						class:is-shared={point.shared}
						style={`left:${positionOf(point.elapsed)}%`}
						title={`Scene ${point.number} · ${point.heading}`}
						aria-label={`Scene ${point.number}, ${point.heading}`}
						onclick={() => {
							onopen({ kind: 'scene', id: point.sceneId });
							ongoto(point.sceneId);
						}}
					></button>
				{/each}
			</div>
			<div class="strip__scale">
				<span>{formatTimecode(0)}</span>
				<span>{formatTimecode(totalSeconds)}</span>
			</div>
		</section>

		<div class="columns">
			<section class="arc" aria-label={`${facts.name} through the screenplay`}>
				<h3>{facts.name}</h3>
				<ol class="steps">
					{#each arc as point, index (point.sceneId)}
						<li class="step" class:is-shared={point.shared}>
							<span class="step__dot" aria-hidden="true"></span>
							<div>
								<button
									type="button"
									class="step__scene"
									onclick={() => {
										onopen({ kind: 'scene', id: point.sceneId });
										ongoto(point.sceneId);
									}}
								>
									Scene {point.number} · {point.heading}
								</button>
								<div class="step__meta">
									<span>{formatTimecode(point.elapsed)}</span>
									{#if index === 0}<span class="step__flag">First appearance</span>{/if}
									{#if index === arc.length - 1 && arc.length > 1}
										<span class="step__flag">Last appearance</span>
									{/if}
									{#if point.shared && otherFacts}
										<span class="step__flag step__flag--shared">With {otherFacts.name}</span>
									{/if}
								</div>
								{#each point.beats as beat (beat.id)}
									<button
										type="button"
										class="step__beat"
										onclick={() => onopen({ kind: 'beat', id: beat.id })}
									>
										{beat.title}
									</button>
								{/each}
							</div>
						</li>
					{/each}
				</ol>
			</section>

			<aside class="relationship">
				{#if otherFacts}
					<h3>{facts.name} &amp; {otherFacts.name}</h3>
					{#if sharedScenes.length === 0}
						<p class="empty">These two never share a scene.</p>
					{:else}
						<dl class="relationship__facts">
							<div>
								<dt>First together</dt>
								<dd>Scene {sharedScenes[0].number}</dd>
							</div>
							<div>
								<dt>Last together</dt>
								<dd>Scene {sharedScenes.at(-1)?.number}</dd>
							</div>
							<div>
								<dt>Shared scenes</dt>
								<dd>{sharedScenes.length}</dd>
							</div>
							<div>
								<dt>Apart</dt>
								<dd>{facts.sceneIds.length - sharedScenes.length}</dd>
							</div>
						</dl>
						<ul class="relationship__list">
							{#each sharedScenes as point (point.sceneId)}
								<li>
									<button
										type="button"
										onclick={() => {
											onopen({ kind: 'scene', id: point.sceneId });
											ongoto(point.sceneId);
										}}
									>
										{point.number}. {point.heading}
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				{:else}
					<h3>Relationships</h3>
					<ul class="relationship__list">
						{#each facts.relationships.slice(0, 12) as relation (relation.name)}
							<li>
								<button type="button" onclick={() => (secondary = relation.name)}>
									{relation.name}
									<span>{relation.sharedScenes} shared</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</aside>
		</div>
	{/if}
</div>

<style>
	.timeline {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-5);
	}

	.pickers {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}

	.pickers label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 200px;
	}

	.pickers span {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.pickers select {
		height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.empty {
		max-width: 60ch;
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
	}

	.stats div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stats span {
		font-size: 1.125rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.stats small {
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.strip__track {
		position: relative;
		height: 44px;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: linear-gradient(
			to right,
			color-mix(in srgb, var(--color-indigo-core) 22%, var(--color-surface-1)),
			var(--color-surface-1)
		);
	}

	.strip__mark {
		position: absolute;
		top: 8px;
		width: 5px;
		height: 28px;
		margin-left: -2px;
		border: 0;
		border-radius: 3px;
		background: var(--color-accent);
	}

	.strip__mark.is-shared {
		background: var(--color-warning);
		height: 36px;
		top: 4px;
	}

	.strip__mark:hover {
		outline: 2px solid var(--color-accent-bright);
		outline-offset: 1px;
	}

	.strip__scale {
		display: flex;
		justify-content: space-between;
		margin-top: var(--space-1);
		font-family: var(--font-mono);
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
	}

	h3 {
		margin-bottom: var(--space-3);
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.steps {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-left: var(--space-5);
	}

	.steps::before {
		content: '';
		position: absolute;
		left: 5px;
		top: 6px;
		bottom: 6px;
		width: 1px;
		background: color-mix(in srgb, var(--color-accent) 40%, transparent);
	}

	.step {
		position: relative;
	}

	.step__dot {
		position: absolute;
		left: calc(-1 * var(--space-5) + 1px);
		top: 5px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--color-accent);
		box-shadow: 0 0 0 3px var(--color-background);
	}

	.step.is-shared .step__dot {
		background: var(--color-warning);
	}

	.step__scene {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
		background: transparent;
		text-align: left;
	}

	.step__scene:hover {
		color: var(--color-accent);
	}

	.step__meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin-top: 2px;
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.step__flag {
		color: var(--color-text-secondary);
	}

	.step__flag--shared {
		color: var(--color-warning);
	}

	.step__beat {
		display: block;
		margin-top: var(--space-1);
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.step__beat:hover {
		border-color: var(--color-accent);
	}

	.relationship {
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		height: fit-content;
	}

	.relationship__facts {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}

	.relationship__facts dt {
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.relationship__facts dd {
		margin: 1px 0 0;
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.relationship__list {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.relationship__list button {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		background: transparent;
		text-align: left;
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.relationship__list button:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.relationship__list span {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	@media (min-width: 1000px) {
		.columns {
			grid-template-columns: minmax(0, 1fr) 300px;
		}
	}
</style>
