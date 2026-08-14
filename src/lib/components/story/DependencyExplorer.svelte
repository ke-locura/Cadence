<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import EntityPicker from './EntityPicker.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import {
		DEPENDENCY_KIND_LABELS,
		DEPENDENCY_KINDS,
		type DependencyKind,
		type StoryRef
	} from '$lib/story/types';
	import { brokenDependencies } from '$lib/story/health';

	/**
	 * The dependency explorer, which is a story debugger.
	 *
	 * Setups and payoffs are the load-bearing structure of a screenplay and the
	 * thing a writer most often loses track of during a rewrite. This is where
	 * those links are made, inspected, and - when the writer cuts one end - where
	 * the consequence gets said out loud.
	 *
	 * The warning is the point. Cadence never repairs a broken link, never
	 * rewrites a scene, never guesses at a replacement. It says which scene has
	 * lost its support and offers the four things a person might actually want:
	 * open it, keep the link but stop warning, silence it, or delete it.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
		/** Pre-filled source when arriving from "Create dependency" elsewhere. */
		initialSource?: StoryRef | null;
	}

	let { story, ongoto, onopen, initialSource = null }: Props = $props();

	const graph = $derived(story.graph);
	const broken = $derived(brokenDependencies(graph));

	let source = $state<StoryRef | null>(null);
	let target = $state<StoryRef | null>(null);
	let kind = $state<DependencyKind>('setup');
	let label = $state('');
	let busy = $state(false);
	let filter = $state<'all' | DependencyKind>('all');

	// A source handed in from the sidecar arrives after mount; adopt it once so a
	// writer who clicked "Create dependency" on a scene finds it already chosen.
	let adopted = $state<string | null>(null);
	$effect(() => {
		const incoming = initialSource;
		if (!incoming) return;
		const key = `${incoming.kind}:${incoming.id}`;
		if (adopted === key) return;
		adopted = key;
		source = incoming;
	});

	const visible = $derived(
		graph.dependencies.filter((dependency) => filter === 'all' || dependency.kind === filter)
	);

	const inspected = $derived<StoryRef | null>(story.selection ?? null);
	const inspectedLinks = $derived(inspected ? graph.dependenciesFor(inspected) : null);
	const affected = $derived(inspected?.kind === 'scene' ? graph.affectedBy(inspected.id) : []);

	const canCreate = $derived(
		source !== null &&
			target !== null &&
			!(source.kind === target.kind && source.id === target.id) &&
			!busy
	);

	async function create(): Promise<void> {
		if (!canCreate || !source || !target) return;
		busy = true;
		try {
			await story.addDependency({ kind, source, target, label: label.trim() });
			label = '';
			target = null;
		} finally {
			busy = false;
		}
	}

	function describe(ref: StoryRef): string {
		return graph.resolve(ref)?.title ?? 'Missing';
	}

	function openRef(ref: StoryRef): void {
		onopen(ref);
		if (ref.kind === 'scene') ongoto(ref.id);
	}
</script>

<div class="deps">
	{#if broken.length > 0}
		<section class="warnings" aria-label="Dependency warnings">
			{#each broken as dependency (dependency.id)}
				{@const sourceGone = graph.resolve(dependency.source) === null}
				{@const survivor = sourceGone ? dependency.target : dependency.source}
				{@const survivorNode = graph.resolve(survivor)}
				<article class="warning">
					<div class="warning__icon"><TriangleAlert size={16} aria-hidden="true" /></div>
					<div class="warning__body">
						<h3 class="warning__title">
							{survivorNode?.title ?? 'A linked object'} has lost the other end of a
							{DEPENDENCY_KIND_LABELS[dependency.kind].toLowerCase()} link
						</h3>
						<p class="warning__detail">
							{#if dependency.label}
								“{dependency.label}”:
							{/if}
							{sourceGone ? 'The setup' : 'The payoff'} is no longer in the screenplay. Nothing has been
							changed.
						</p>
						<div class="warning__actions">
							{#if survivorNode}
								<button type="button" class="pill" onclick={() => openRef(survivorNode.ref)}>
									Open {survivorNode.title}
								</button>
							{/if}
							<button
								type="button"
								class="pill"
								onclick={() => void story.setDependencyStatus(dependency.id, 'intentional')}
							>
								Mark intentional
							</button>
							<button
								type="button"
								class="pill"
								onclick={() => void story.setDependencyStatus(dependency.id, 'dismissed')}
							>
								Dismiss
							</button>
							<button
								type="button"
								class="pill pill--quiet"
								onclick={() => void story.deleteDependency(dependency.id)}
							>
								Delete link
							</button>
						</div>
					</div>
				</article>
			{/each}
		</section>
	{/if}

	<div class="deps__grid">
		<section class="list" aria-label="Dependencies">
			<header class="list__head">
				<h3>Links</h3>
				<div class="filters">
					<button
						type="button"
						class="filter"
						class:is-active={filter === 'all'}
						onclick={() => (filter = 'all')}
					>
						All {graph.dependencies.length}
					</button>
					{#each DEPENDENCY_KINDS as value (value)}
						<button
							type="button"
							class="filter"
							class:is-active={filter === value}
							onclick={() => (filter = value)}
						>
							{DEPENDENCY_KIND_LABELS[value]}
						</button>
					{/each}
				</div>
			</header>

			{#if visible.length === 0}
				<p class="empty">
					No links yet. A dependency records that one part of the story needs another - the key lost
					in Scene 15 and the vault it opens in Scene 72.
				</p>
			{:else}
				<ul class="edges">
					{#each visible as dependency (dependency.id)}
						{@const sourceNode = graph.resolve(dependency.source)}
						{@const targetNode = graph.resolve(dependency.target)}
						<li class="edge" class:is-muted={dependency.status !== 'active'}>
							<div class="edge__line">
								<button
									type="button"
									class="edge__end"
									class:is-broken={!sourceNode}
									onclick={() => openRef(dependency.source)}
								>
									{describe(dependency.source)}
								</button>
								<span class="edge__arrow" aria-hidden="true">
									{dependency.kind === 'depends_on' ? '←' : '→'}
								</span>
								<button
									type="button"
									class="edge__end"
									class:is-broken={!targetNode}
									onclick={() => openRef(dependency.target)}
								>
									{describe(dependency.target)}
								</button>
							</div>
							<div class="edge__meta">
								<span class="edge__kind">{DEPENDENCY_KIND_LABELS[dependency.kind]}</span>
								{#if dependency.label}<span class="edge__label">{dependency.label}</span>{/if}
								{#if dependency.status !== 'active'}
									<span class="edge__status">{dependency.status}</span>
								{/if}
								<button
									type="button"
									class="edge__remove"
									onclick={() => void story.deleteDependency(dependency.id)}
								>
									Remove
								</button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}

			<form
				class="create"
				onsubmit={(event) => {
					event.preventDefault();
					void create();
				}}
			>
				<h3>New link</h3>
				<div class="create__row">
					<EntityPicker
						{graph}
						label="From"
						value={source}
						onchange={(ref) => (source = ref)}
						placeholder="Source"
					/>
					<label class="create__kind">
						<span>Kind</span>
						<select bind:value={kind}>
							{#each DEPENDENCY_KINDS as value (value)}
								<option {value}>{DEPENDENCY_KIND_LABELS[value]}</option>
							{/each}
						</select>
					</label>
					<EntityPicker
						{graph}
						label="To"
						value={target}
						onchange={(ref) => (target = ref)}
						placeholder="Target"
					/>
				</div>
				<label class="create__label">
					<span>What the link is about</span>
					<input
						type="text"
						bind:value={label}
						placeholder="the key, the confession, the money"
						maxlength="200"
					/>
				</label>
				<button type="submit" class="create__submit" disabled={!canCreate}>Create link</button>
			</form>
		</section>

		<aside class="inspect" aria-label="Selected object">
			{#if !inspected || !inspectedLinks}
				<p class="empty">Select a scene or object to see what it depends on.</p>
			{:else}
				{@const node = graph.resolve(inspected)}
				<h3>{node?.title ?? 'Missing'}</h3>
				<p class="inspect__sub">{node?.subtitle ?? ''}</p>

				<section class="inspect__block">
					<h4>Depends on / pays off</h4>
					{#if inspectedLinks.incoming.length === 0}
						<p class="empty">Nothing.</p>
					{:else}
						<ul class="inspect__rows">
							{#each inspectedLinks.incoming as dependency (dependency.id)}
								<li>
									<button type="button" onclick={() => openRef(dependency.source)}>
										{describe(dependency.source)}
										<span>{dependency.label || DEPENDENCY_KIND_LABELS[dependency.kind]}</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				<section class="inspect__block">
					<h4>Sets up</h4>
					{#if inspectedLinks.outgoing.length === 0}
						<p class="empty">Nothing.</p>
					{:else}
						<ul class="inspect__rows">
							{#each inspectedLinks.outgoing as dependency (dependency.id)}
								<li>
									<button type="button" onclick={() => openRef(dependency.target)}>
										{describe(dependency.target)}
										<span>{dependency.label || DEPENDENCY_KIND_LABELS[dependency.kind]}</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				{#if affected.length > 0}
					<section class="inspect__block">
						<h4>Scenes that would be affected</h4>
						<ul class="inspect__rows">
							{#each affected as node (node.ref.id)}
								<li>
									<button type="button" onclick={() => openRef(node.ref)}>
										{node.title}
										<span>{node.subtitle}</span>
									</button>
								</li>
							{/each}
						</ul>
						<p class="inspect__note">Followed through the links you made, up to three steps out.</p>
					</section>
				{/if}
			{/if}
		</aside>
	</div>
</div>

<style>
	.deps {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-5);
	}

	.warnings {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.warning {
		display: flex;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in srgb, var(--color-warning) 34%, transparent);
		border-left-width: 3px;
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--color-warning) 7%, var(--color-surface-1));
	}

	.warning__icon {
		color: var(--color-warning);
		padding-top: 2px;
	}

	.warning__title {
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1.4;
		color: var(--color-text-primary);
	}

	.warning__detail {
		margin-top: 2px;
		font-size: 0.75rem;
		line-height: 1.55;
		color: var(--color-text-secondary);
	}

	.warning__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}

	.pill {
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.pill:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.pill--quiet {
		border-color: transparent;
		background: transparent;
		color: var(--color-text-muted);
	}

	.deps__grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
	}

	h3 {
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	h4 {
		margin-bottom: var(--space-2);
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.list__head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}

	.filter {
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: transparent;
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.filter.is-active {
		border-color: var(--color-accent);
		color: var(--color-accent-bright);
	}

	.empty {
		max-width: 62ch;
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.edges {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-bottom: var(--space-5);
	}

	.edge {
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.edge.is-muted {
		opacity: 0.62;
	}

	.edge__line {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
	}

	.edge__end {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
		background: transparent;
		text-align: left;
	}

	.edge__end:hover {
		color: var(--color-accent);
	}

	.edge__end.is-broken {
		color: var(--color-warning);
		text-decoration: line-through;
	}

	.edge__arrow {
		color: var(--color-accent);
	}

	.edge__meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-2);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.edge__label {
		color: var(--color-text-secondary);
	}

	.edge__status {
		padding: 1px var(--space-2);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
	}

	.edge__remove {
		margin-left: auto;
		font-size: 0.6875rem;
		color: var(--color-text-muted);
		background: transparent;
	}

	.edge__remove:hover {
		color: var(--color-danger);
	}

	.create {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
	}

	.create__row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 150px minmax(0, 1fr);
		gap: var(--space-3);
		align-items: end;
	}

	.create__kind {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.create__kind span,
	.create__label span {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.create__kind select,
	.create__label input {
		height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.75rem;
	}

	.create__label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.create__submit {
		align-self: flex-start;
		padding: var(--space-2) var(--space-5);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.75rem;
		font-weight: 500;
	}

	.create__submit:disabled {
		opacity: 0.45;
	}

	.inspect {
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		height: fit-content;
	}

	.inspect h3 {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		text-transform: none;
		letter-spacing: 0;
		color: var(--color-text-primary);
	}

	.inspect__sub {
		margin-bottom: var(--space-4);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.inspect__block {
		margin-bottom: var(--space-4);
	}

	.inspect__rows {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.inspect__rows button {
		display: flex;
		flex-direction: column;
		gap: 1px;
		width: 100%;
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		text-align: left;
		font-size: 0.75rem;
		color: var(--color-text-primary);
		background: transparent;
	}

	.inspect__rows button:hover {
		background: var(--color-surface-2);
	}

	.inspect__rows span {
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.inspect__note {
		margin-top: var(--space-2);
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	@media (min-width: 1100px) {
		.deps__grid {
			grid-template-columns: minmax(0, 1fr) 300px;
		}
	}
</style>
