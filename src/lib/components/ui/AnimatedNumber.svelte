<script lang="ts">
	/**
	 * A number that counts to its value instead of appearing. Statistics read
	 * as measurements when they move: the count says "this was computed for
	 * you just now", where a static digit says "this was always here".
	 *
	 * Reduced motion renders the final value immediately. Tabular figures stop
	 * the layout breathing while the digits change.
	 */

	interface Props {
		value: number;
		/** Rendered after the digits, inside the same tabular span. */
		suffix?: string;
		durationMs?: number;
	}

	let { value, suffix = '', durationMs = 640 }: Props = $props();

	let displayed = $state(0);

	$effect(() => {
		const target = value;
		if (typeof window === 'undefined') {
			displayed = target;
			return;
		}
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			displayed = target;
			return;
		}

		const from = displayed;
		const start = performance.now();
		let frame = 0;

		const step = (now: number) => {
			const progress = Math.min(1, (now - start) / durationMs);
			// The same decelerating shape as the motion tokens: fast out, soft landing.
			const eased = 1 - Math.pow(1 - progress, 3);
			displayed = Math.round(from + (target - from) * eased);
			if (progress < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	});
</script>

<span class="count" aria-hidden="true">{displayed.toLocaleString()}{suffix}</span>
<span class="sr-only">{value.toLocaleString()}{suffix}</span>

<style>
	.count {
		font-variant-numeric: tabular-nums;
	}
</style>
