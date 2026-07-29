<script lang="ts">
	import { untrack } from 'svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';

	interface Props {
		session: EditorSession;
		onclose: () => void;
	}

	let { session, onclose }: Props = $props();

	let query = $state(untrack(() => session.search.query));
	let replacement = $state(untrack(() => session.search.replacement));
	let caseSensitive = $state(untrack(() => session.search.caseSensitive));
	let firstInput = $state<HTMLInputElement>();

	const count = $derived(session.searchMatches.length);
	const activeLabel = $derived(
		count === 0 ? '0 results' : `${session.search.activeIndex + 1} of ${count}`
	);

	function runSearch(): void {
		session.setSearch(query, caseSensitive);
	}

	function onQueryInput(value: string): void {
		query = value;
		runSearch();
	}

	function toggleCase(): void {
		caseSensitive = !caseSensitive;
		runSearch();
	}

	function onReplacementInput(value: string): void {
		replacement = value;
		session.setReplacement(value);
	}

	function close(): void {
		session.setSearch('', caseSensitive);
		onclose();
	}

	$effect(() => {
		firstInput?.focus();
	});
</script>

<section class="find" role="search" aria-label="Find and replace">
	<div class="find__row">
		<input
			bind:this={firstInput}
			class="find__input"
			type="text"
			aria-label="Find"
			placeholder="Find in screenplay"
			value={query}
			oninput={(event) => onQueryInput(event.currentTarget.value)}
			onkeydown={(event) => {
				if (event.key === 'Enter') {
					event.preventDefault();
					if (event.shiftKey) session.prevMatch();
					else session.nextMatch();
				} else if (event.key === 'Escape') {
					event.preventDefault();
					close();
				}
			}}
		/>
		<span class="find__count" aria-live="polite">{activeLabel}</span>
		<button
			type="button"
			class="find__icon"
			aria-label="Previous result"
			onclick={() => session.prevMatch()}
		>
			<ChevronUp size={16} aria-hidden="true" />
		</button>
		<button
			type="button"
			class="find__icon"
			aria-label="Next result"
			onclick={() => session.nextMatch()}
		>
			<ChevronDown size={16} aria-hidden="true" />
		</button>
		<button
			type="button"
			class="find__toggle"
			aria-pressed={caseSensitive}
			title="Match case"
			onclick={toggleCase}
		>
			Aa
		</button>
		<button type="button" class="find__icon" aria-label="Close find" onclick={close}>
			<X size={16} aria-hidden="true" />
		</button>
	</div>

	<div class="find__row">
		<input
			class="find__input"
			type="text"
			aria-label="Replace with"
			placeholder="Replace with"
			value={replacement}
			oninput={(event) => onReplacementInput(event.currentTarget.value)}
			onkeydown={(event) => {
				if (event.key === 'Escape') {
					event.preventDefault();
					close();
				}
			}}
		/>
		<button
			type="button"
			class="find__btn"
			disabled={count === 0}
			onclick={() => session.replaceCurrent()}
		>
			Replace
		</button>
		<button
			type="button"
			class="find__btn"
			disabled={count === 0}
			onclick={() => session.replaceAll()}
		>
			Replace all
		</button>
	</div>
</section>

<style>
	.find {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
		background: var(--color-surface-2);
		animation: cadence-find-enter var(--motion-duration-standard) var(--motion-ease-enter);
	}

	@keyframes cadence-find-enter {
		from {
			opacity: 0;
			transform: translateY(calc(-1 * var(--motion-distance-sm)));
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.find__row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.find__input {
		flex: 1;
		min-width: 0;
		height: 34px;
		padding: 0 var(--space-3);
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.find__input:focus-visible {
		border-color: var(--color-accent);
	}

	.find__count {
		font-size: 0.75rem;
		color: var(--color-text-muted);
		min-width: 64px;
		text-align: right;
	}

	.find__icon,
	.find__toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
		border: 1px solid transparent;
	}

	.find__icon:hover,
	.find__toggle:hover {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.find__toggle {
		font-size: 0.8125rem;
		font-weight: 600;
	}

	.find__toggle[aria-pressed='true'] {
		background: color-mix(in srgb, var(--color-accent) 20%, transparent);
		color: var(--color-accent-bright);
		border-color: var(--color-accent-muted);
	}

	.find__btn {
		height: 34px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border-default);
		background: var(--color-surface-1);
		color: var(--color-text-primary);
		font-size: 0.8125rem;
	}

	.find__btn:hover:not(:disabled) {
		background: var(--color-surface-3);
	}

	.find__btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
