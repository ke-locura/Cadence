<script lang="ts">
	import { paletteRows, type PaletteContext, type PaletteRow } from '$lib/command/palette';

	/**
	 * Type, and get the thing.
	 *
	 * One component serving two doors: the palette searches commands and
	 * screenplay entities, quick open searches entities only. They share the
	 * matcher and the list so ranking can never disagree between them, and so a
	 * writer learns one interaction rather than two.
	 *
	 * Kept deliberately plain. A palette is read in about a second, and anything
	 * decorative in it is something between the writer and the row they came for.
	 */

	interface Props {
		context: PaletteContext;
		/** Quick open restricts the list to scenes, characters and locations. */
		entitiesOnly?: boolean;
		onclose: () => void;
	}

	let { context, entitiesOnly = false, onclose }: Props = $props();

	let query = $state('');
	let activeIndex = $state(0);
	let input = $state<HTMLInputElement>();
	let listbox = $state<HTMLUListElement>();

	const rows = $derived(paletteRows(query, context, { entitiesOnly }));

	// The list changes under the cursor as the writer types, so the selection
	// returns to the top rather than staying on whatever row inherited the index.
	$effect(() => {
		void query;
		activeIndex = 0;
	});

	$effect(() => {
		input?.focus();
	});

	/** Keep the highlighted row in view when arrowing past the fold. */
	$effect(() => {
		void activeIndex;
		listbox?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
	});

	function labelOf(row: PaletteRow): string {
		return row.type === 'command' ? row.command.title : row.entity.title;
	}

	function groupOf(row: PaletteRow): string {
		return row.type === 'command' ? row.command.group : row.entity.kind;
	}

	function run(row: PaletteRow): void {
		// Closed first: several commands move focus, and a palette still on screen
		// when the caret lands in the script is a palette in the way.
		onclose();
		if (row.type === 'command') row.command.run();
		else row.entity.run();
	}

	function onKeydown(event: KeyboardEvent): void {
		if (rows.length === 0 && event.key !== 'Escape') return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			activeIndex = (activeIndex + 1) % rows.length;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			activeIndex = (activeIndex - 1 + rows.length) % rows.length;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const row = rows[activeIndex];
			if (row) run(row);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			onclose();
		}
	}

	/** Split a label so matched characters can be marked without a regex. */
	function segments(label: string, positions: readonly number[]) {
		const hit = new Set(positions);
		return [...label].map((character, index) => ({ character, hit: hit.has(index) }));
	}
</script>

<!-- The backdrop closes on click; the dialog stops the click reaching it. -->
<div class="palette" data-testid="command-palette">
	<button type="button" class="palette__backdrop" aria-label="Close" tabindex="-1" onclick={onclose}
	></button>
	<div
		class="palette__panel"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		aria-label={entitiesOnly ? 'Go to scene or character' : 'Command palette'}
		onkeydown={onKeydown}
	>
		<input
			bind:this={input}
			bind:value={query}
			class="palette__input"
			type="text"
			role="combobox"
			aria-expanded="true"
			aria-controls="palette-results"
			aria-activedescendant={rows[activeIndex] ? `palette-row-${activeIndex}` : undefined}
			aria-autocomplete="list"
			placeholder={entitiesOnly
				? 'Go to a scene, character or location'
				: 'Search commands, scenes, characters'}
			spellcheck="false"
			autocomplete="off"
		/>

		{#if rows.length === 0}
			<p class="palette__empty">
				{query.trim().length === 0
					? 'Start typing to search your screenplay.'
					: `Nothing matches “${query.trim()}”.`}
			</p>
		{:else}
			<ul
				bind:this={listbox}
				class="palette__list"
				id="palette-results"
				role="listbox"
				aria-label="Results"
			>
				{#each rows as row, index (row.type === 'command' ? row.command.id : row.entity.id)}
					<li
						id={`palette-row-${index}`}
						class="palette__row"
						class:is-active={index === activeIndex}
						role="option"
						aria-selected={index === activeIndex}
					>
						<button type="button" class="palette__button" onclick={() => run(row)}>
							<span class="palette__label">
								{#each segments(labelOf(row), row.positions) as part, position (position)}
									{#if part.hit}<mark>{part.character}</mark>{:else}{part.character}{/if}
								{/each}
							</span>
							<span class="palette__meta">
								{#if row.type === 'entity' && row.entity.detail}
									<span class="palette__detail">{row.entity.detail}</span>
								{/if}
								{#if row.type === 'command' && row.command.hint}
									<kbd>{row.command.hint}</kbd>
								{/if}
								<span class="palette__group">{groupOf(row)}</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.palette {
		position: fixed;
		inset: 0;
		z-index: 80;
		display: flex;
		justify-content: center;
		/* Start, not stretch: a row-direction flex container would otherwise pull
		   the panel to the full height of the screen regardless of its rows. */
		align-items: flex-start;
		padding: clamp(var(--space-8), 12vh, var(--space-24)) var(--space-4) var(--space-4);
	}

	/* A real button, so dismissing by clicking away is reachable rather than a
	   click handler bolted onto a div that no keyboard can use. */
	.palette__backdrop {
		position: absolute;
		inset: 0;
		border: 0;
		background: color-mix(in srgb, #000 55%, transparent);
		cursor: default;
	}

	.palette__panel {
		position: relative;
		display: flex;
		flex-direction: column;
		width: min(100%, 620px);
		max-height: min(60vh, 520px);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-4);
		overflow: hidden;
	}

	.palette__input {
		flex: none;
		height: 52px;
		padding: 0 var(--space-5);
		border: 0;
		border-bottom: 1px solid var(--color-border-subtle);
		background: transparent;
		color: var(--color-text-primary);
		font-size: var(--text-md);
	}

	.palette__input::placeholder {
		color: var(--color-text-muted);
	}

	.palette__empty {
		padding: var(--space-6) var(--space-5);
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	/* Shrink to the rows it has. A palette holding one result should be one
	   result tall, not a tall empty box with a line in it. */
	.palette__list {
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
		padding: var(--space-2);
	}

	.palette__button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		background: transparent;
		color: inherit;
		text-align: left;
	}

	.palette__row.is-active .palette__button,
	.palette__button:hover {
		background: color-mix(in srgb, var(--color-accent) 16%, transparent);
	}

	.palette__label {
		min-width: 0;
		overflow: hidden;
		font-size: var(--text-sm);
		color: var(--color-text-primary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* The matched characters, marked without changing the line's rhythm. */
	.palette__label mark {
		background: transparent;
		color: var(--color-accent-bright);
		font-weight: var(--weight-semibold);
	}

	.palette__meta {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		flex: none;
	}

	.palette__detail,
	.palette__group {
		font-size: var(--text-2xs);
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.palette__group {
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.palette__meta kbd {
		font-size: var(--text-2xs);
		color: var(--color-text-muted);
		font-family: var(--font-mono);
	}

	@media (max-width: 620px) {
		.palette__detail {
			display: none;
		}
	}
</style>
