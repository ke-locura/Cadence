<script lang="ts">
	import type { ScreenplayElementCommand } from '$lib/screenplay';

	interface Props {
		items: ScreenplayElementCommand[];
		activeIndex: number;
		query: string;
		x: number;
		y: number;
		above: boolean;
		maxHeight: number;
		onselect: (item: ScreenplayElementCommand) => void;
		onhover: (index: number) => void;
	}

	let { items, activeIndex, query, x, y, above, maxHeight, onselect, onhover }: Props = $props();
</script>

<div
	id="screenplay-element-menu"
	class="command-menu"
	class:command-menu--above={above}
	style="left: {x}px; top: {y}px; max-height: {maxHeight}px;"
	role="listbox"
	aria-label="Screenplay element"
>
	<div class="command-menu__head" role="presentation">
		<span>Choose next element</span>
		<kbd>Esc</kbd>
	</div>
	{#if query}
		<p class="command-menu__query" role="presentation">Filter: {query}</p>
	{/if}
	{#if items.length > 0}
		<ul role="presentation">
			{#each items as item, index (item.type)}
				<li role="presentation">
					<button
						id={`screenplay-element-option-${item.type}`}
						type="button"
						role="option"
						tabindex="-1"
						aria-selected={index === activeIndex}
						class:is-active={index === activeIndex}
						onmousedown={(event) => event.preventDefault()}
						onclick={() => onselect(item)}
						onmouseenter={() => onhover(index)}
					>
						<span>{item.label}</span>
						<kbd>{item.shortcut}</kbd>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="command-menu__empty" role="presentation">No matching element</p>
	{/if}
</div>

<style>
	.command-menu {
		position: fixed;
		z-index: 70;
		width: min(300px, calc(100vw - 16px));
		max-height: min(330px, calc(100vh - 16px));
		overflow-y: auto;
		padding: 4px;
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		box-shadow: var(--shadow-panel);
		animation: cadence-command-enter var(--motion-duration-fast) var(--motion-ease-enter);
	}

	.command-menu--above {
		transform: translateY(-100%);
	}

	.command-menu__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 8px;
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-secondary);
	}

	.command-menu__query,
	.command-menu__empty {
		padding: 6px 8px;
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 36px;
		padding: 6px 8px;
		border-radius: 2px;
		background: transparent;
		color: var(--color-text-secondary);
		font-size: 0.8125rem;
		text-align: left;
	}

	button:hover,
	button.is-active {
		background: color-mix(in srgb, var(--color-accent) 18%, transparent);
		color: var(--color-text-primary);
	}

	kbd {
		font-family: var(--font-mono);
		font-size: 0.625rem;
		font-weight: 400;
		text-transform: none;
		letter-spacing: 0;
		color: var(--color-text-secondary);
	}

	@keyframes cadence-command-enter {
		from {
			opacity: 0;
			transform: translateY(var(--motion-distance-xs));
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.command-menu--above {
		animation-name: cadence-command-enter-above;
	}

	@keyframes cadence-command-enter-above {
		from {
			opacity: 0;
			transform: translateY(calc(-100% - var(--motion-distance-xs)));
		}
		to {
			opacity: 1;
			transform: translateY(-100%);
		}
	}
</style>
