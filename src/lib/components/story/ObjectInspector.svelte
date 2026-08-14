<script lang="ts">
	import type { StoryGraph } from '$lib/story/graph';
	import type { StoryRef } from '$lib/story/types';
	import { STORY_ENTITY_LABELS } from '$lib/story/types';
	import { formatSceneSeconds } from '$lib/story/pacing';
	import { BEAT_STATUS_LABELS } from '$lib/beats/types';

	/**
	 * One object, shown as what it is.
	 *
	 * The inspector for everything: scene, character, location, prop, beat,
	 * thread. Each kind renders only the facts that kind has, because a panel
	 * that showed an empty "Dialogue lines" row on a location would be padding a shape
	 * rather than describing an object.
	 *
	 * Every number here is derived from the canonical screenplay or from a
	 * writer-authored record. Nothing on this panel is inferred.
	 */

	interface Props {
		graph: StoryGraph;
		target: StoryRef;
		/** Open another object in the inspector. */
		onopen?: (ref: StoryRef) => void;
		/** Jump the screenplay to a scene. */
		ongoto?: (sceneId: string) => void;
		onfindreferences?: (ref: StoryRef) => void;
		/** Start a dependency with this object as the source. */
		oncreatedependency?: (ref: StoryRef) => void;
		onrename?: (ref: StoryRef) => void;
		compact?: boolean;
	}

	let {
		graph,
		target,
		onopen,
		ongoto,
		onfindreferences,
		oncreatedependency,
		onrename,
		compact = false
	}: Props = $props();

	const node = $derived(graph.resolve(target));
	const sceneFacts = $derived(target.kind === 'scene' ? graph.sceneFacts(target.id) : null);
	const characterFacts = $derived(
		target.kind === 'character' ? graph.characterFacts(target.id) : null
	);
	const locationFacts = $derived(
		target.kind === 'location' ? graph.locationFacts(target.id) : null
	);
	const prop = $derived(target.kind === 'prop' ? graph.prop(target.id) : null);
	const beat = $derived(target.kind === 'beat' ? graph.beat(target.id) : null);
	const thread = $derived(target.kind === 'thread' ? graph.thread(target.id) : null);
	const links = $derived(graph.dependenciesFor(target));
	const lore = $derived(graph.loreFor(target));

	const threadBeats = $derived(
		thread ? graph.beats.filter((entry) => entry.threadIds.includes(thread.id)) : []
	);

	function sceneLabel(sceneId: string): string {
		const scene = graph.scene(sceneId);
		return scene ? `${scene.number}. ${scene.heading}` : 'Scene removed';
	}

	function openScene(sceneId: string): void {
		const heading = graph.headingOf(sceneId);
		if (heading) ongoto?.(sceneId);
		onopen?.({ kind: 'scene', id: sceneId });
	}
</script>

<div class="inspect" class:is-compact={compact}>
	{#if !node}
		<p class="inspect__gone">
			This {STORY_ENTITY_LABELS[target.kind].toLowerCase()} is no longer in the screenplay.
		</p>
	{:else}
		<header class="inspect__head">
			<span class="inspect__kind">{STORY_ENTITY_LABELS[target.kind]}</span>
			<h3 class="inspect__title">{node.title}</h3>
			<p class="inspect__sub">{node.subtitle}</p>
		</header>

		{#if sceneFacts}
			{@const scene = sceneFacts.scene}
			<dl class="facts">
				{#if scene.summary}
					<div class="facts__row facts__row--wide">
						<dt>Synopsis</dt>
						<dd>{scene.summary}</dd>
					</div>
				{/if}
				<div class="facts__row">
					<dt>Time</dt>
					<dd>{scene.timeOfDay ?? 'Not set'}</dd>
				</div>
				<div class="facts__row">
					<dt>Runtime</dt>
					<dd>{sceneFacts.pacing ? formatSceneSeconds(sceneFacts.pacing.seconds) : '-'}</dd>
				</div>
				<div class="facts__row">
					<dt>Page</dt>
					<dd>{scene.page}</dd>
				</div>
				{#if sceneFacts.pacing}
					<div class="facts__row">
						<dt>Density</dt>
						<dd>{sceneFacts.pacing.wordsPerMinute} w/min</dd>
					</div>
				{/if}
			</dl>

			{#if sceneFacts.pacing && sceneFacts.pacing.labels.length > 0}
				<ul class="chips chips--quiet">
					{#each sceneFacts.pacing.labels as label (label)}
						<li class="chip">{label}</li>
					{/each}
				</ul>
			{/if}

			{#if scene.location}
				<section class="block">
					<h4>Location</h4>
					<button
						type="button"
						class="link"
						onclick={() => onopen?.({ kind: 'location', id: scene.location ?? '' })}
					>
						{scene.location}
					</button>
				</section>
			{/if}

			{#if scene.characters.length > 0}
				<section class="block">
					<h4>Characters</h4>
					<ul class="chips">
						{#each scene.characters as name (name)}
							<li>
								<button
									type="button"
									class="chip chip--action"
									onclick={() => onopen?.({ kind: 'character', id: name })}
								>
									{name}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if sceneFacts.beats.length > 0}
				<section class="block">
					<h4>Beats</h4>
					<ul class="rows">
						{#each sceneFacts.beats as entry (entry.id)}
							<li>
								<button
									type="button"
									class="row"
									onclick={() => onopen?.({ kind: 'beat', id: entry.id })}
								>
									<span class="row__title">{entry.title}</span>
									<span class="row__meta">{BEAT_STATUS_LABELS[entry.status]}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if sceneFacts.threads.length > 0}
				<section class="block">
					<h4>Story threads</h4>
					<ul class="chips">
						{#each sceneFacts.threads as entry (entry.id)}
							<li>
								<button
									type="button"
									class="chip chip--action"
									onclick={() => onopen?.({ kind: 'thread', id: entry.id })}
								>
									{entry.title}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if sceneFacts.props.length > 0}
				<section class="block">
					<h4>Props</h4>
					<ul class="chips">
						{#each sceneFacts.props as entry (entry.id)}
							<li>
								<button
									type="button"
									class="chip chip--action"
									onclick={() => onopen?.({ kind: 'prop', id: entry.id })}
								>
									{entry.name}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if sceneFacts.states.length > 0}
				<section class="block">
					<h4>Declared state</h4>
					<ul class="rows">
						{#each sceneFacts.states as state (state.id)}
							<li class="row row--static">
								<span class="row__title"
									>{graph.resolve(state.subject)?.title ?? state.subject.id}</span
								>
								<span class="row__meta">{state.state}</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- Annotation counts appear only when there are any: an empty framework
			     of zeroes tells the writer nothing and costs them a glance. -->
			{#if sceneFacts.notes.length + sceneFacts.highlights.length + sceneFacts.bookmarks.length > 0}
				<section class="block">
					<h4>Marks</h4>
					<ul class="chips chips--quiet">
						{#if sceneFacts.unresolvedNotes > 0}
							<li class="chip chip--attention">{sceneFacts.unresolvedNotes} unresolved</li>
						{/if}
						{#if sceneFacts.notes.length > 0}
							<li class="chip">{sceneFacts.notes.length} notes</li>
						{/if}
						{#if sceneFacts.highlights.length > 0}
							<li class="chip">{sceneFacts.highlights.length} highlights</li>
						{/if}
						{#if sceneFacts.bookmarks.length > 0}
							<li class="chip">{sceneFacts.bookmarks.length} bookmarks</li>
						{/if}
					</ul>
				</section>
			{/if}
		{/if}

		{#if characterFacts}
			<dl class="facts">
				<div class="facts__row">
					<dt>Scenes</dt>
					<dd>{characterFacts.sceneIds.length}</dd>
				</div>
				<div class="facts__row">
					<dt>Speeches</dt>
					<dd>{characterFacts.dialogueCount}</dd>
				</div>
				<div class="facts__row">
					<dt>Words</dt>
					<dd>{characterFacts.words}</dd>
				</div>
				<div class="facts__row">
					<dt>Alone in</dt>
					<dd>{characterFacts.aloneSceneIds.length}</dd>
				</div>
			</dl>

			{#if characterFacts.sceneIds.length > 0}
				<section class="block">
					<h4>Appearances</h4>
					<ul class="rows">
						{#each characterFacts.sceneIds.slice(0, compact ? 6 : 40) as sceneId (sceneId)}
							<li>
								<button type="button" class="row" onclick={() => openScene(sceneId)}>
									<span class="row__title">{sceneLabel(sceneId)}</span>
									{#if characterFacts.aloneSceneIds.includes(sceneId)}
										<span class="row__meta">Alone</span>
									{/if}
								</button>
							</li>
						{/each}
					</ul>
					{#if compact && characterFacts.sceneIds.length > 6}
						<p class="more">{characterFacts.sceneIds.length - 6} more</p>
					{/if}
				</section>
			{/if}

			{#if characterFacts.relationships.length > 0}
				<section class="block">
					<h4>Shares scenes with</h4>
					<ul class="rows">
						{#each characterFacts.relationships.slice(0, compact ? 5 : 20) as relation (relation.name)}
							<li>
								<button
									type="button"
									class="row"
									onclick={() => onopen?.({ kind: 'character', id: relation.name })}
								>
									<span class="row__title">{relation.name}</span>
									<span class="row__meta">{relation.sharedScenes}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if characterFacts.props.length > 0}
				<section class="block">
					<h4>Carries</h4>
					<ul class="chips">
						{#each characterFacts.props as entry (entry.id)}
							<li>
								<button
									type="button"
									class="chip chip--action"
									onclick={() => onopen?.({ kind: 'prop', id: entry.id })}
								>
									{entry.name}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if characterFacts.beats.length > 0}
				<section class="block">
					<h4>Beats</h4>
					<ul class="rows">
						{#each characterFacts.beats.slice(0, compact ? 4 : 30) as entry (entry.id)}
							<li>
								<button
									type="button"
									class="row"
									onclick={() => onopen?.({ kind: 'beat', id: entry.id })}
								>
									<span class="row__title">{entry.title}</span>
									<span class="row__meta">{BEAT_STATUS_LABELS[entry.status]}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}

		{#if locationFacts}
			<dl class="facts">
				<div class="facts__row">
					<dt>Scenes</dt>
					<dd>{locationFacts.sceneIds.length}</dd>
				</div>
				<div class="facts__row">
					<dt>Usage</dt>
					<dd>{locationFacts.derived?.usage ?? 'unknown'}</dd>
				</div>
				<div class="facts__row">
					<dt>Screen time</dt>
					<dd>{formatSceneSeconds(locationFacts.totalSeconds)}</dd>
				</div>
			</dl>

			<section class="block">
				<h4>Scenes here</h4>
				<ul class="rows">
					{#each locationFacts.sceneIds.slice(0, compact ? 6 : 40) as sceneId (sceneId)}
						<li>
							<button type="button" class="row" onclick={() => openScene(sceneId)}>
								<span class="row__title">{sceneLabel(sceneId)}</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>

			{#if locationFacts.characters.length > 0}
				<section class="block">
					<h4>Usually present</h4>
					<ul class="chips">
						{#each locationFacts.characters.slice(0, 8) as entry (entry.name)}
							<li>
								<button
									type="button"
									class="chip chip--action"
									onclick={() => onopen?.({ kind: 'character', id: entry.name })}
								>
									{entry.name} · {entry.scenes}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}

		{#if prop}
			{#if prop.description}
				<p class="prose">{prop.description}</p>
			{/if}
			{#if prop.owner}
				<section class="block">
					<h4>Owner</h4>
					<button
						type="button"
						class="link"
						onclick={() => onopen?.({ kind: 'character', id: prop.owner ?? '' })}
					>
						{prop.owner}
					</button>
				</section>
			{/if}
			{#if prop.significance}
				<section class="block">
					<h4>Significance</h4>
					<p class="prose">{prop.significance}</p>
				</section>
			{/if}
			<section class="block">
				<h4>Appearances</h4>
				{#if prop.appearances.length === 0}
					<p class="empty">Not linked to a scene yet.</p>
				{:else}
					<ul class="rows">
						{#each prop.appearances as appearance (appearance.sceneId)}
							<li>
								<button type="button" class="row" onclick={() => openScene(appearance.sceneId)}>
									<span class="row__title">{sceneLabel(appearance.sceneId)}</span>
									<span class="row__meta">{appearance.kind}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if beat}
			{#if beat.description}
				<p class="prose">{beat.description}</p>
			{/if}
			<dl class="facts">
				<div class="facts__row">
					<dt>Status</dt>
					<dd>{BEAT_STATUS_LABELS[beat.status]}</dd>
				</div>
				<div class="facts__row">
					<dt>Scene</dt>
					<dd>
						{#if beat.sceneId && graph.scene(beat.sceneId)}
							{sceneLabel(beat.sceneId)}
						{:else if beat.sceneId}
							Scene removed
						{:else}
							Not yet written
						{/if}
					</dd>
				</div>
			</dl>
			{#if beat.threadIds.length > 0}
				<section class="block">
					<h4>Threads</h4>
					<ul class="chips">
						{#each beat.threadIds as threadId (threadId)}
							{@const entry = graph.thread(threadId)}
							{#if entry}
								<li>
									<button
										type="button"
										class="chip chip--action"
										onclick={() => onopen?.({ kind: 'thread', id: threadId })}
									>
										{entry.title}
									</button>
								</li>
							{/if}
						{/each}
					</ul>
				</section>
			{/if}
		{/if}

		{#if thread}
			{#if thread.description}
				<p class="prose">{thread.description}</p>
			{/if}
			<section class="block">
				<h4>Beats on this thread</h4>
				{#if threadBeats.length === 0}
					<p class="empty">Nothing is following this thread yet.</p>
				{:else}
					<ul class="rows">
						{#each threadBeats as entry (entry.id)}
							<li>
								<button
									type="button"
									class="row"
									onclick={() => onopen?.({ kind: 'beat', id: entry.id })}
								>
									<span class="row__title">{entry.title}</span>
									<span class="row__meta">
										{entry.sceneId && graph.scene(entry.sceneId)
											? `Scene ${graph.scene(entry.sceneId)?.number}`
											: BEAT_STATUS_LABELS[entry.status]}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<!-- Dependencies are shown for every kind of object, because every kind can
		     be one end of one. Nothing is drawn when there are none. -->
		{#if links.outgoing.length > 0}
			<section class="block">
				<h4>{target.kind === 'scene' ? 'Sets up / references' : 'Outgoing'}</h4>
				<ul class="rows">
					{#each links.outgoing as dependency (dependency.id)}
						{@const other = graph.resolve(dependency.target)}
						<li>
							<button
								type="button"
								class="row"
								class:is-broken={!other}
								onclick={() => other && onopen?.(other.ref)}
							>
								<span class="row__title">{other?.title ?? 'Missing'}</span>
								<span class="row__meta">{dependency.label || dependency.kind}</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if links.incoming.length > 0}
			<section class="block">
				<h4>{target.kind === 'scene' ? 'Pays off / depends on' : 'Incoming'}</h4>
				<ul class="rows">
					{#each links.incoming as dependency (dependency.id)}
						{@const other = graph.resolve(dependency.source)}
						<li>
							<button
								type="button"
								class="row"
								class:is-broken={!other}
								onclick={() => other && onopen?.(other.ref)}
							>
								<span class="row__title">{other?.title ?? 'Missing'}</span>
								<span class="row__meta">{dependency.label || dependency.kind}</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if lore.length > 0}
			<section class="block">
				<h4>Lore</h4>
				<ul class="rows">
					{#each lore as fact (fact.id)}
						<li class="row row--static">
							<span class="row__title">{fact.title}</span>
							{#if fact.body}<span class="row__body">{fact.body}</span>{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<div class="actions">
			{#if node.headingElementId && target.kind === 'scene'}
				<button type="button" class="action" onclick={() => ongoto?.(target.id)}>
					Go to scene
				</button>
			{:else if node.headingElementId}
				<button
					type="button"
					class="action"
					onclick={() => {
						const first = graph.references(target).find((entry) => entry.ref.kind === 'scene');
						if (first) ongoto?.(first.ref.id);
					}}
				>
					Go to definition
				</button>
			{/if}
			{#if onfindreferences}
				<button type="button" class="action" onclick={() => onfindreferences(target)}>
					Find references
				</button>
			{/if}
			{#if oncreatedependency}
				<button type="button" class="action" onclick={() => oncreatedependency(target)}>
					Create dependency
				</button>
			{/if}
			{#if onrename && (target.kind === 'character' || target.kind === 'location')}
				<button type="button" class="action" onclick={() => onrename(target)}>Rename</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.inspect {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-4);
	}

	.inspect.is-compact {
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
	}

	.inspect__gone,
	.empty {
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	.inspect__kind {
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-accent);
	}

	.inspect__title {
		margin-top: 2px;
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
		color: var(--color-text-primary);
		font-family: var(--font-mono);
	}

	.inspect__sub {
		margin-top: 2px;
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.facts {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--color-surface-2) 55%, transparent);
	}

	.facts__row--wide {
		grid-column: 1 / -1;
	}

	.facts dt {
		font-size: 0.625rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}

	.facts dd {
		margin: 2px 0 0;
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--color-text-primary);
	}

	.block h4 {
		margin-bottom: var(--space-2);
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.chip {
		display: inline-block;
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.chips--quiet .chip {
		font-family: var(--font-sans);
		letter-spacing: 0.02em;
	}

	.chip--action:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.chip--attention {
		border-color: color-mix(in srgb, var(--color-warning) 45%, transparent);
		color: var(--color-warning);
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		text-align: left;
		background: transparent;
	}

	.row:hover {
		background: var(--color-surface-2);
	}

	.row--static:hover {
		background: transparent;
	}

	.row.is-broken .row__title {
		color: var(--color-warning);
		text-decoration: line-through;
	}

	.row__title {
		font-size: 0.8125rem;
		line-height: 1.4;
		color: var(--color-text-primary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row__meta {
		flex: none;
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.row__body {
		flex: 1 0 100%;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.prose {
		font-size: 0.8125rem;
		line-height: 1.55;
		color: var(--color-text-secondary);
	}

	.link {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-accent);
		background: transparent;
	}

	.link:hover {
		color: var(--color-accent-bright);
	}

	.more {
		margin-top: var(--space-1);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border-subtle);
	}

	.action {
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.action:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}
</style>
