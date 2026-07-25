<script lang="ts">
	import type { SuggestionItem } from '$lib/screenplay';

	interface Props {
		title: string;
		items: SuggestionItem[];
		activeIndex: number;
		x: number;
		y: number;
		above: boolean;
		maxHeight: number;
		onselect: (item: SuggestionItem) => void;
		onhover: (index: number) => void;
	}

	let { title, items, activeIndex, x, y, above, maxHeight, onselect, onhover }: Props = $props();
</script>

<div
	id="screenplay-suggestion-menu"
	class="suggest"
	class:suggest--above={above}
	style="left: {x}px; top: {y}px; max-height: {maxHeight}px;"
	role="listbox"
	aria-label={title}
	tabindex="-1"
>
	<p class="suggest__title" role="presentation">{title}</p>
	{#if items.length > 0}
		<ul class="suggest__list" role="presentation">
			{#each items as item, index (item.id)}
				<li role="presentation">
					<button
						id={`screenplay-suggestion-option-${index}`}
						type="button"
						role="option"
						tabindex="-1"
						aria-selected={index === activeIndex}
						class="suggest__item"
						class:is-active={index === activeIndex}
						onmousedown={(event) => event.preventDefault()}
						onclick={() => onselect(item)}
						onmouseenter={() => onhover(index)}
					>
						<span class="suggest__label">{item.label}</span>
						{#if item.hint}
							<span class="suggest__hint">{item.hint}</span>
						{/if}
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="suggest__empty" role="presentation">
			No project characters yet. Type a new cue or press Escape.
		</p>
	{/if}
</div>

<style>
	.suggest {
		position: fixed;
		z-index: 60;
		min-width: 200px;
		max-width: 320px;
		max-height: 240px;
		overflow-y: auto;
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-panel);
		padding: var(--space-1);
		animation: cadence-suggestion-enter var(--motion-duration-fast) var(--motion-ease-enter);
	}

	.suggest--above {
		transform: translateY(-100%);
	}

	.suggest__title {
		padding: 4px var(--space-2);
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-secondary);
	}

	.suggest__list {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.suggest__empty {
		max-width: 28ch;
		padding: 6px var(--space-2) var(--space-2);
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--color-text-secondary);
	}

	.suggest__item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		width: 100%;
		padding: 6px var(--space-2);
		border-radius: var(--radius-sm);
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
		background: transparent;
		text-align: left;
		transition:
			background-color var(--motion-duration-instant) var(--motion-ease-standard),
			color var(--motion-duration-instant) var(--motion-ease-standard);
	}

	@keyframes cadence-suggestion-enter {
		from {
			opacity: 0;
			transform: translateY(var(--motion-distance-xs));
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.suggest--above {
		animation-name: cadence-suggestion-enter-above;
	}

	@keyframes cadence-suggestion-enter-above {
		from {
			opacity: 0;
			transform: translateY(calc(-100% - var(--motion-distance-xs)));
		}
		to {
			opacity: 1;
			transform: translateY(-100%);
		}
	}

	.suggest__item.is-active {
		background: color-mix(in srgb, var(--color-accent) 20%, transparent);
		color: var(--color-text-primary);
	}

	.suggest__label {
		font-family: var(--font-mono);
		letter-spacing: -0.01em;
	}

	.suggest__hint {
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}
</style>
