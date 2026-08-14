<script lang="ts">
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import {
		PROP_APPEARANCE_KINDS,
		PROP_APPEARANCE_LABELS,
		type PropAppearanceKind,
		type StoryRef
	} from '$lib/story/types';

	/**
	 * Props.
	 *
	 * Explicit objects, created by the writer, never harvested from the prose.
	 * A screenplay is full of nouns and almost none of them are props; a system
	 * that promoted every one would bury the gun in a pile of coffee cups.
	 *
	 * An appearance says what happens to the prop in that scene - introduced,
	 * used, lost - and that is what makes "where is the gun after Scene 31" a
	 * question with an answer, and what the continuity check reads.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onopen: (ref: StoryRef) => void;
	}

	let { story, ongoto, onopen }: Props = $props();

	const graph = $derived(story.graph);
	let name = $state('');
	let busy = $state(false);
	let selectedId = $state<string | null>(null);

	const selected = $derived(graph.props.find((prop) => prop.id === selectedId) ?? null);
	const currentSceneId = $derived(story.selection?.kind === 'scene' ? story.selection.id : null);

	async function create(): Promise<void> {
		const trimmed = name.trim();
		if (trimmed.length === 0 || busy) return;
		busy = true;
		try {
			const prop = await story.addProp({ name: trimmed });
			if (prop) {
				name = '';
				selectedId = prop.id;
			}
		} finally {
			busy = false;
		}
	}
</script>

<div class="props">
	<form
		class="add"
		onsubmit={(event) => {
			event.preventDefault();
			void create();
		}}
	>
		<input type="text" bind:value={name} placeholder="Name a prop" maxlength="120" />
		<button type="submit" disabled={name.trim().length === 0 || busy}>Add</button>
	</form>

	{#if graph.props.length === 0}
		<p class="empty">
			A prop is an object the story cares about - the gun, the key, the letter. Name one and you can
			ask where it is at any point in the screenplay.
		</p>
	{:else}
		<ul class="list">
			{#each graph.props as prop (prop.id)}
				<li>
					<button
						type="button"
						class="item"
						class:is-active={selectedId === prop.id}
						onclick={() => {
							selectedId = selectedId === prop.id ? null : prop.id;
							onopen({ kind: 'prop', id: prop.id });
						}}
					>
						<span class="item__name">{prop.name}</span>
						<span class="item__count">
							{prop.appearances.length}
							{prop.appearances.length === 1 ? 'scene' : 'scenes'}
						</span>
					</button>

					{#if selected && selected.id === prop.id}
						<div class="detail">
							<label class="field">
								<span>Owner</span>
								<select
									value={selected.owner ?? ''}
									onchange={(event) =>
										void story.updateProp(prop.id, {
											owner: event.currentTarget.value || null
										})}
								>
									<option value="">Nobody</option>
									{#each graph.characters as character (character.name)}
										<option value={character.name}>{character.name}</option>
									{/each}
								</select>
							</label>

							<label class="field">
								<span>What it means</span>
								<textarea
									rows="2"
									value={selected.significance}
									placeholder="Why this object matters"
									onchange={(event) =>
										void story.updateProp(prop.id, {
											significance: event.currentTarget.value
										})}></textarea>
							</label>

							<div class="field">
								<span>Appearances</span>
								{#if selected.appearances.length === 0}
									<p class="none">Not in any scene yet.</p>
								{:else}
									<ul class="appearances">
										{#each selected.appearances as appearance (appearance.sceneId)}
											{@const scene = graph.scene(appearance.sceneId)}
											<li>
												<button
													type="button"
													class="appearance__scene"
													onclick={() => ongoto(appearance.sceneId)}
												>
													{scene ? `${scene.number}. ${scene.heading}` : 'Scene removed'}
												</button>
												<select
													aria-label="What happens here"
													value={appearance.kind}
													onchange={(event) =>
														void story.setPropAppearance(prop.id, {
															sceneId: appearance.sceneId,
															kind: event.currentTarget.value as PropAppearanceKind,
															note: appearance.note
														})}
												>
													{#each PROP_APPEARANCE_KINDS as kind (kind)}
														<option value={kind}>{PROP_APPEARANCE_LABELS[kind]}</option>
													{/each}
												</select>
												<button
													type="button"
													class="appearance__remove"
													aria-label="Remove this appearance"
													onclick={() =>
														void story.removePropAppearance(prop.id, appearance.sceneId)}
												>
													×
												</button>
											</li>
										{/each}
									</ul>
								{/if}

								{#if currentSceneId && !selected.appearances.some((entry) => entry.sceneId === currentSceneId)}
									{@const scene = graph.scene(currentSceneId)}
									{#if scene}
										<button
											type="button"
											class="appearance__add"
											onclick={() =>
												void story.setPropAppearance(prop.id, {
													sceneId: currentSceneId,
													kind: 'present',
													note: ''
												})}
										>
											Add to Scene {scene.number}
										</button>
									{/if}
								{/if}
							</div>

							<button type="button" class="delete" onclick={() => void story.deleteProp(prop.id)}>
								Delete prop
							</button>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.props {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
	}

	.add {
		display: flex;
		gap: var(--space-2);
	}

	.add input {
		flex: 1;
		min-width: 0;
		height: 32px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.add button {
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: 0.75rem;
	}

	.add button:disabled {
		opacity: 0.45;
	}

	.empty,
	.none {
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.item {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		background: transparent;
		text-align: left;
	}

	.item:hover,
	.item.is-active {
		background: var(--color-surface-2);
	}

	.item__name {
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.item__count {
		flex: none;
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin: var(--space-2) 0 var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.field > span {
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.field select,
	.field textarea {
		width: 100%;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.75rem;
		font-family: inherit;
		resize: vertical;
	}

	.appearances {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.appearances li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 92px 20px;
		align-items: center;
		gap: var(--space-1);
	}

	.appearance__scene {
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
		background: transparent;
		text-align: left;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.appearance__scene:hover {
		color: var(--color-accent);
	}

	.appearances select {
		height: 26px;
		font-size: 0.625rem;
	}

	.appearance__remove {
		width: 20px;
		height: 20px;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text-muted);
	}

	.appearance__remove:hover {
		color: var(--color-danger);
	}

	.appearance__add {
		align-self: flex-start;
		margin-top: var(--space-1);
		padding: 2px var(--space-2);
		border: 1px dashed var(--color-border-default);
		border-radius: var(--radius-full);
		background: transparent;
		font-size: 0.625rem;
		color: var(--color-text-secondary);
	}

	.appearance__add:hover {
		border-color: var(--color-accent);
	}

	.delete {
		align-self: flex-start;
		font-size: 0.625rem;
		color: var(--color-text-muted);
		background: transparent;
	}

	.delete:hover {
		color: var(--color-danger);
	}
</style>
