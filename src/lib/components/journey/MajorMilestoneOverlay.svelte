<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, props, ARIA, test id, the per-word split and the --craft-word-index
	custom property are verbatim from the SSR region. `$props.id()` is recovered
	from the compiled `props_id($$renderer)` call. The style block is extracted from
	_page.D75MFU9Q.css by its svelte-1634x4 scope hash; that stylesheet is 65 KB and
	carries 29 scopes, so only the 13 rules belonging to this component were taken.

	INFERRED, because SSR compilation erases event handlers and never runs effects:
	the hold-then-leave sequence, the initial focus on the card, and the call to
	`onreturnfocus`. The artifact proves each of these exists. There is a `holdMs`
	prop defaulting to 5000, a `craft-overlay--leaving` class rendered false whose
	only rule is the exit animation, `tabindex="-1"` on a card that nothing else
	would focus, and an `onreturnfocus` prop with no other possible caller.

	INDETERMINATE: the outer element compiles to `aria-hidden={undefined}`, so an
	expression was there but its value at render time was undefined. Tying it to
	`leaving` is the reading consistent with `leaving === false` during SSR, and it
	is the one guess in this file. It affects only whether assistive technology
	sees the decorative layer while it fades out.
-->
<script lang="ts">
	import type { Milestone } from '$lib/craft/types';

	interface Props {
		milestone: Milestone;
		projectTitle: string;
		onclose: () => void;
		onreturnfocus: () => void;
		holdMs?: number;
	}

	let { milestone, projectTitle, onclose, onreturnfocus, holdMs = 5000 }: Props = $props();

	const uid = $props.id();
	const titleId = `craft-overlay-title-${uid}`;

	let leaving = $state(false);
	let card = $state<HTMLElement | null>(null);

	const words = $derived(milestone.title.split(/\s+/).filter(Boolean));

	$effect(() => {
		const key = milestone.key;
		leaving = false;
		card?.focus();
		const timer = setTimeout(() => {
			if (key === milestone.key) leaving = true;
		}, holdMs);
		return () => clearTimeout(timer);
	});

	function onanimationend(event: AnimationEvent): void {
		// The card and every word animate too, so only the overlay's own exit ends it.
		if (!leaving || event.target !== event.currentTarget) return;
		onclose();
		onreturnfocus();
	}
</script>

<div
	class="craft-overlay"
	class:craft-overlay--leaving={leaving}
	data-testid="major-milestone"
	aria-hidden={leaving ? 'true' : undefined}
	{onanimationend}
>
	<div
		bind:this={card}
		class="craft-overlay__card"
		role="dialog"
		aria-modal="true"
		aria-labelledby={titleId}
		tabindex="-1"
	>
		<p class="craft-overlay__project">{projectTitle}</p>
		<h2 id={titleId} class="craft-overlay__title" aria-label={milestone.title}>
			{#each words as word, index (index)}
				<span class="craft-overlay__word" style={`--craft-word-index:${index}`} aria-hidden="true">
					{word}
				</span>
			{/each}
		</h2>
	</div>
</div>

<p class="sr-only" role="status" aria-live="polite">{projectTitle}. {milestone.title}.</p>

<style>
	.craft-overlay {
		position: fixed;
		inset: 0;
		z-index: 90;
		display: grid;
		place-items: center;
		padding: var(--space-8);
		background: rgb(0 0 0 / 60%);
		backdrop-filter: blur(8px);
		animation: craft-overlay-in var(--motion-duration-slow) var(--motion-ease-enter) both;
	}

	.craft-overlay--leaving {
		animation: craft-overlay-out var(--motion-duration-slow) var(--motion-ease-exit) both;
	}

	.craft-overlay__card {
		max-width: min(44rem, 100%);
		text-align: center;
		animation: craft-card-in var(--motion-duration-slow) var(--motion-ease-settle) both;
	}

	.craft-overlay__card:focus-visible {
		outline: none;
	}

	.craft-overlay__project {
		font-size: var(--text-2xl);
		font-weight: var(--weight-medium);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #fff;
		text-wrap: balance;
	}

	.craft-overlay__title {
		margin-top: var(--space-5);
		font-size: var(--text-md);
		font-weight: var(--weight-normal);
		letter-spacing: 0.22em;
		text-transform: uppercase;
		color: rgb(255 255 255 / 72%);
	}

	.craft-overlay__word {
		display: inline-block;
		animation: craft-word-in var(--motion-duration-slow) var(--motion-ease-enter) both;
		animation-delay: calc(var(--motion-duration-slow) + var(--craft-word-index) * 90ms);
	}

	.craft-overlay__word:not(:last-child) {
		margin-right: var(--space-2);
	}

	@keyframes craft-overlay-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes craft-overlay-out {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}

	@keyframes craft-card-in {
		from {
			opacity: 0;
			transform: scale(0.98);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@keyframes craft-word-in {
		from {
			opacity: 0;
			transform: translate3d(0, var(--motion-distance-xs), 0);
		}
		to {
			opacity: 1;
			transform: translate(0, 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.craft-overlay,
		.craft-overlay--leaving,
		.craft-overlay__card,
		.craft-overlay__word {
			animation-duration: 0s;
			animation-delay: 0s;
		}
	}
</style>
