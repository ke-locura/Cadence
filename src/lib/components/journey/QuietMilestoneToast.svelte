<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, props, ARIA, test id and comments are verbatim from the SSR region. The
	style block is recovered from RuntimePanel.CzR18Q8S.css by its svelte-1gev446
	scope hash, extracted from that stylesheet rather than copied wholesale.

	INFERRED, because SSR compilation erases event handlers and never runs effects:
	the dismissal sequence. What the artifact proves is the shape of it. There is a
	`visibleMs` prop defaulting to 3000, an `onclose` prop, and a
	`quiet-toast--leaving` class the SSR output renders as false, whose only rule is
	the exit animation. So the toast is visible for `visibleMs`, then leaves, then
	reports closed.

	The leave is ended by `animationend` rather than a second timer, deliberately:
	the exit duration lives in CSS as var(--motion-duration-slow), and a timer here
	would have to restate it as a number the artifact does not contain. Reading the
	animation avoids inventing a constant, but the mechanism is still an inference
	and is marked as one.
-->
<script lang="ts">
	import type { Milestone } from '$lib/craft/types';

	interface Props {
		milestone: Milestone;
		onclose: () => void;
		/** Exposed for tests. The timings are the design, not defaults to tune. */
		visibleMs?: number;
	}

	let { milestone, onclose, visibleMs = 3000 }: Props = $props();

	let leaving = $state(false);

	$effect(() => {
		// Re-armed per milestone, so a replaced toast starts its own dwell.
		const key = milestone.key;
		leaving = false;
		const timer = setTimeout(() => {
			if (key === milestone.key) leaving = true;
		}, visibleMs);
		return () => clearTimeout(timer);
	});

	function onanimationend(): void {
		if (leaving) onclose();
	}
</script>

<div
	class="quiet-toast"
	class:quiet-toast--leaving={leaving}
	role="status"
	aria-live="polite"
	aria-atomic="true"
	data-testid="quiet-milestone"
	{onanimationend}
>
	{milestone.title}
</div>

<style>
	.quiet-toast {
		position: fixed;
		left: 50%;
		bottom: var(--space-8);
		z-index: 56;
		max-width: min(28rem, calc(100vw - var(--space-8)));
		padding: var(--space-3) var(--space-5);
		border: 1px solid rgb(255 255 255 / 10%);
		border-radius: var(--radius-full);
		background: rgb(18 18 18 / 96%);
		box-shadow: var(--elevation-3);
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		letter-spacing: 0.02em;
		color: #f2f0f4;
		text-align: center;
		pointer-events: none;
		animation: quiet-toast-in var(--motion-duration-preview) var(--motion-ease-enter) both;
	}

	.quiet-toast--leaving {
		animation: quiet-toast-out var(--motion-duration-slow) var(--motion-ease-exit) both;
	}

	@keyframes quiet-toast-in {
		from {
			opacity: 0;
			transform: translate3d(-50%, var(--motion-distance-sm), 0);
		}
		to {
			opacity: 1;
			transform: translate(-50%);
		}
	}

	@keyframes quiet-toast-out {
		from {
			opacity: 1;
			transform: translate(-50%);
		}
		to {
			opacity: 0;
			transform: translate3d(-50%, var(--motion-distance-xs), 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.quiet-toast,
		.quiet-toast--leaving {
			animation-duration: 0s;
			transform: translate(-50%);
		}
	}
</style>
