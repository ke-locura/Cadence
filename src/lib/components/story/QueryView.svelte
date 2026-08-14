<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import {
		CLAUSE_LABELS,
		deriveActs,
		queryPresets,
		runQuery,
		type QueryClause,
		type StoryQuery
	} from '$lib/story/query';
	import { BEAT_STATUSES, BEAT_STATUS_LABELS } from '$lib/beats/types';
	import { formatSceneSeconds } from '$lib/story/pacing';
	import { TIME_OF_DAY } from '$lib/screenplay';
	import type { StoryRef } from '$lib/story/types';

	/**
	 * The story inspector.
	 *
	 * Ask the screenplay a question and get an answer that is literally correct.
	 * Clauses are ANDed, which is what "John, in the kitchen, without Sarah"
	 * means, and each one is a control rather than a phrase to be parsed: no
	 * guessing sits between the writer and the result.
	 *
	 * The language stays the writer's. Nothing here says SELECT, WHERE or JOIN,
	 * even though that is exactly what is happening underneath.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
	}

	let { story, ongoto, onopen }: Props = $props();

	const graph = $derived(story.graph);
	const acts = $derived(deriveActs(graph));
	const presets = $derived(queryPresets(graph));

	let query = $state<StoryQuery>({ subject: 'scene', clauses: [] });

	const result = $derived(runQuery(graph, query));

	const SCENE_CLAUSE_TYPES: Array<QueryClause['type']> = [
		'character_present',
		'character_absent',
		'character_alone',
		'location_is',
		'time_is',
		'prop_present',
		'thread_is',
		'act_is',
		'has_beats',
		'has_synopsis',
		'unresolved_notes',
		'after_scene',
		'before_scene',
		'runtime_over',
		'runtime_under'
	];

	const BEAT_CLAUSE_TYPES: Array<QueryClause['type']> = [
		'beat_status',
		'beat_character',
		'beat_thread',
		'beat_link'
	];

	const availableTypes = $derived(
		query.subject === 'scene' ? SCENE_CLAUSE_TYPES : BEAT_CLAUSE_TYPES
	);

	/** The first sensible value for a clause type, so a new row is never empty. */
	function defaultValue(type: QueryClause['type']): string {
		switch (type) {
			case 'character_present':
			case 'character_absent':
			case 'character_alone':
			case 'beat_character':
				return graph.characters[0]?.name ?? '';
			case 'location_is':
				return graph.locations[0]?.name ?? '';
			case 'time_is':
				return TIME_OF_DAY[0] ?? 'DAY';
			case 'prop_present':
				return graph.props[0]?.id ?? '';
			case 'thread_is':
			case 'beat_thread':
				return graph.threads[0]?.id ?? '';
			case 'act_is':
				return acts[0]?.label ?? '';
			case 'after_scene':
			case 'before_scene':
				return graph.scenes[0]?.id ?? '';
			case 'runtime_over':
				return '90';
			case 'runtime_under':
				return '30';
			case 'beat_status':
				return BEAT_STATUSES[0];
			case 'beat_link':
				return 'unlinked';
			default:
				return 'yes';
		}
	}

	function addClause(): void {
		const type = availableTypes[0];
		query = {
			...query,
			clauses: [...query.clauses, { type, value: defaultValue(type) } as QueryClause]
		};
	}

	function setType(index: number, type: QueryClause['type']): void {
		const clauses = [...query.clauses];
		clauses[index] = { type, value: defaultValue(type) } as QueryClause;
		query = { ...query, clauses };
	}

	function setValue(index: number, value: string): void {
		const clauses = [...query.clauses];
		clauses[index] = { ...clauses[index], value } as QueryClause;
		query = { ...query, clauses };
	}

	function removeClause(index: number): void {
		query = { ...query, clauses: query.clauses.filter((_, position) => position !== index) };
	}

	function setSubject(subject: StoryQuery['subject']): void {
		// Clauses do not survive a subject change: a beat clause is meaningless
		// against scenes, and silently dropping half of them would be worse than
		// starting the question again.
		query = { subject, clauses: [] };
	}

	/** Which control a clause needs. Text is the fallback, never the default. */
	function optionsFor(clause: QueryClause): Array<{ value: string; label: string }> | null {
		switch (clause.type) {
			case 'character_present':
			case 'character_absent':
			case 'character_alone':
			case 'beat_character':
				return graph.characters.map((entry) => ({ value: entry.name, label: entry.name }));
			case 'location_is':
				return graph.locations.map((entry) => ({ value: entry.name, label: entry.name }));
			case 'time_is':
				return TIME_OF_DAY.map((entry) => ({ value: entry, label: entry }));
			case 'prop_present':
				return graph.props.map((entry) => ({ value: entry.id, label: entry.name }));
			case 'thread_is':
			case 'beat_thread':
				return graph.threads.map((entry) => ({ value: entry.id, label: entry.title }));
			case 'act_is':
				return acts.map((entry) => ({ value: entry.label, label: entry.label }));
			case 'after_scene':
			case 'before_scene':
				return graph.scenes.map((entry) => ({
					value: entry.id,
					label: `${entry.number}. ${entry.heading}`
				}));
			case 'has_beats':
			case 'has_synopsis':
			case 'unresolved_notes':
				return [
					{ value: 'yes', label: 'Yes' },
					{ value: 'no', label: 'No' }
				];
			case 'beat_status':
				return BEAT_STATUSES.map((entry) => ({ value: entry, label: BEAT_STATUS_LABELS[entry] }));
			case 'beat_link':
				return [
					{ value: 'linked', label: 'Written' },
					{ value: 'unlinked', label: 'Not yet written' },
					{ value: 'orphaned', label: 'Scene removed' }
				];
			default:
				return null;
		}
	}
</script>

<div class="query">
	<section class="builder" aria-label="Build a question">
		<div class="builder__subject">
			<span class="builder__lead">Show me</span>
			<div class="builder__toggle">
				<button
					type="button"
					class:is-active={query.subject === 'scene'}
					onclick={() => setSubject('scene')}
				>
					scenes
				</button>
				<button
					type="button"
					class:is-active={query.subject === 'beat'}
					onclick={() => setSubject('beat')}
				>
					beats
				</button>
			</div>
		</div>

		{#each query.clauses as clause, index (index)}
			{@const options = optionsFor(clause)}
			<div class="clause">
				<span class="clause__joiner">{index === 0 ? 'where' : 'and'}</span>
				<select
					aria-label="Condition"
					value={clause.type}
					onchange={(event) => setType(index, event.currentTarget.value as QueryClause['type'])}
				>
					{#each availableTypes as type (type)}
						<option value={type}>{CLAUSE_LABELS[type]}</option>
					{/each}
				</select>
				{#if options}
					<select
						aria-label="Value"
						value={clause.value}
						onchange={(event) => setValue(index, event.currentTarget.value)}
					>
						{#each options as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
				{:else}
					<input
						type="number"
						aria-label="Seconds"
						min="0"
						value={clause.value}
						onchange={(event) => setValue(index, event.currentTarget.value)}
					/>
				{/if}
				<button
					type="button"
					class="clause__remove"
					aria-label="Remove this condition"
					onclick={() => removeClause(index)}
				>
					<X size={13} aria-hidden="true" />
				</button>
			</div>
		{/each}

		<button type="button" class="builder__add" onclick={addClause}>
			<Plus size={13} aria-hidden="true" />
			Add a condition
		</button>

		<div class="presets">
			<span class="presets__label">Or ask one of these</span>
			<div class="presets__list">
				{#each presets as preset (preset.id)}
					<button type="button" class="preset" onclick={() => (query = preset.query)}>
						{preset.title}
					</button>
				{/each}
			</div>
		</div>
	</section>

	<section class="results" aria-label="Results">
		<header class="results__head">
			<h3>
				{result.count}
				{result.subject === 'scene'
					? result.count === 1
						? 'scene'
						: 'scenes'
					: result.count === 1
						? 'beat'
						: 'beats'}
			</h3>
			<p>{result.description}</p>
		</header>

		{#if result.count === 0}
			<p class="results__empty">Nothing in the screenplay matches that.</p>
		{:else if result.subject === 'scene'}
			<ul class="rows">
				{#each result.scenes as scene (scene.id)}
					{@const facts = graph.sceneFacts(scene.id)}
					<li>
						<button
							type="button"
							class="row"
							onclick={() => {
								onopen({ kind: 'scene', id: scene.id });
								ongoto(scene.id);
							}}
						>
							<span class="row__number">{scene.number}</span>
							<span class="row__main">
								<span class="row__heading">{scene.heading}</span>
								{#if scene.summary}
									<span class="row__summary">{scene.summary}</span>
								{/if}
								{#if scene.characters.length > 0}
									<span class="row__cast">{scene.characters.join(' · ')}</span>
								{/if}
							</span>
							<span class="row__meta">
								{#if facts?.pacing}{formatSceneSeconds(facts.pacing.seconds)}{/if}
								<span class="row__page">p.{scene.page}</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<ul class="rows">
				{#each result.beats as beat (beat.id)}
					<li>
						<button type="button" class="row" onclick={() => onopen({ kind: 'beat', id: beat.id })}>
							<span class="row__main">
								<span class="row__heading">{beat.title}</span>
								{#if beat.description}
									<span class="row__summary">{beat.description}</span>
								{/if}
							</span>
							<span class="row__meta">
								{BEAT_STATUS_LABELS[beat.status]}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<style>
	.query {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
		padding: var(--space-5);
	}

	.builder {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		height: fit-content;
	}

	.builder__subject {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.builder__lead {
		font-size: 0.875rem;
		color: var(--color-text-secondary);
	}

	.builder__toggle {
		display: flex;
		gap: 2px;
		padding: 2px;
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
	}

	.builder__toggle button {
		padding: 3px var(--space-3);
		border-radius: var(--radius-full);
		font-size: 0.75rem;
		color: var(--color-text-muted);
		background: transparent;
	}

	.builder__toggle button.is-active {
		background: var(--color-accent-action);
		color: #fff;
	}

	.clause {
		display: grid;
		grid-template-columns: 46px minmax(0, 1fr) minmax(0, 1fr) 26px;
		align-items: center;
		gap: var(--space-2);
	}

	.clause__joiner {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		text-align: right;
	}

	.clause select,
	.clause input {
		width: 100%;
		height: 32px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.75rem;
	}

	.clause__remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: var(--radius-sm);
		color: var(--color-text-muted);
		background: transparent;
	}

	.clause__remove:hover {
		color: var(--color-danger);
	}

	.builder__add {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		align-self: flex-start;
		padding: var(--space-1) var(--space-3);
		border: 1px dashed var(--color-border-default);
		border-radius: var(--radius-full);
		background: transparent;
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.builder__add:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.presets {
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border-subtle);
	}

	.presets__label {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.presets__list {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}

	.preset {
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.preset:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.results__head {
		margin-bottom: var(--space-3);
	}

	.results__head h3 {
		font-size: 1rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.results__head p {
		margin-top: 2px;
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.results__empty {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.row {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		text-align: left;
	}

	.row:hover {
		border-color: var(--color-accent);
	}

	.row__number {
		flex: none;
		width: 26px;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.row__main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.row__heading {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.row__summary {
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.row__cast {
		font-family: var(--font-mono);
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.row__meta {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-muted);
	}

	.row__page {
		font-size: 0.625rem;
	}

	@media (min-width: 1100px) {
		.query {
			grid-template-columns: 400px minmax(0, 1fr);
		}
	}
</style>
