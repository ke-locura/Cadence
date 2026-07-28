<script lang="ts">
	/**
	 * The soft light behind a page.
	 *
	 * Two large radial washes drifting on long, offset cycles. It is pure CSS on
	 * a `pointer-events: none` layer, so it costs one composited paint and can
	 * never intercept a click on the content above it: the failure that made
	 * the previous particle canvas risky over interactive cards.
	 *
	 * Reduced motion stops the drift and keeps the static wash, which still
	 * gives the page depth without anything moving.
	 */

	interface Props {
		/** `page` sits behind a full route; `panel` is dimmer, for cards and rails. */
		variant?: 'page' | 'panel';
	}

	let { variant = 'page' }: Props = $props();
</script>

<div class={['ambient', `ambient--${variant}`, 'motion-ambient']} aria-hidden="true">
	<span class="ambient__wash ambient__wash--primary"></span>
	<span class="ambient__wash ambient__wash--secondary"></span>
	<span class="ambient__grain"></span>
</div>

<style>
	.ambient {
		position: absolute;
		inset: 0;
		z-index: 0;
		overflow: hidden;
		pointer-events: none;
		/* Its own stacking context, so page content only needs `z-index: 1`. */
		isolation: isolate;
	}

	.ambient__wash {
		position: absolute;
		display: block;
		border-radius: 50%;
		filter: blur(70px);
		will-change: transform;
	}

	.ambient__wash--primary {
		top: -32%;
		left: -12%;
		width: 68%;
		height: 78%;
		background: radial-gradient(circle at 50% 50%, var(--wash-primary), transparent 68%);
		animation: cadence-drift var(--motion-duration-ambient) ease-in-out infinite;
	}

	.ambient__wash--secondary {
		top: -8%;
		right: -18%;
		width: 62%;
		height: 70%;
		background: radial-gradient(circle at 50% 50%, var(--wash-secondary), transparent 70%);
		animation: cadence-drift-alt calc(var(--motion-duration-ambient) * 1.45) ease-in-out infinite;
	}

	/* A very fine noise field. It stops the large blurs from banding on
	   8-bit displays, which is what makes big gradients look cheap. */
	.ambient__grain {
		position: absolute;
		inset: -50%;
		opacity: 0.035;
		background-image: repeating-conic-gradient(
			from 0deg at 50% 50%,
			#fff 0deg 1deg,
			transparent 1deg 2deg
		);
		background-size: 3px 3px;
		mix-blend-mode: overlay;
	}

	.ambient--panel .ambient__wash {
		filter: blur(52px);
		opacity: 0.6;
	}

	.ambient--panel .ambient__grain {
		display: none;
	}
</style>
