<script lang="ts">
	/**
	 * The room the page sits in.
	 *
	 * Four layers, all on one `pointer-events: none` plane so nothing here can
	 * ever intercept a click on the content above it: a wide indigo key light off
	 * the top right, a cooler fill from the left, a low floor pool that grounds
	 * the composition, and a fine grain that stops the big blurs banding on 8-bit
	 * displays. Each drifts on a long, offset cycle, so the light is felt rather
	 * than watched.
	 *
	 * Reduced motion stops the drift and keeps the static wash, which still gives
	 * the page depth without anything moving.
	 */

	interface Props {
		/** `page` sits behind a full route; `panel` is dimmer, for cards and rails. */
		variant?: 'page' | 'panel';
		/** The orb is the one deliberate object in the light. Hero surfaces only. */
		orb?: boolean;
	}

	let { variant = 'page', orb = false }: Props = $props();
</script>

<div class={['ambient', `ambient--${variant}`, 'motion-ambient']} aria-hidden="true">
	<span class="ambient__wash ambient__wash--key"></span>
	<span class="ambient__wash ambient__wash--fill"></span>
	<span class="ambient__floor"></span>
	{#if orb}
		<span class="ambient__orb"></span>
	{/if}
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
		filter: blur(90px);
		will-change: transform;
	}

	/* The key light. Off-centre on purpose: a symmetrical glow reads as a
	   gradient, an off-centre one reads as a light source in a room. */
	.ambient__wash--key {
		top: -34%;
		right: -14%;
		width: 74%;
		height: 86%;
		background: radial-gradient(circle at 50% 50%, var(--wash-primary), transparent 66%);
		animation: cadence-drift var(--motion-duration-ambient) ease-in-out infinite;
	}

	.ambient__wash--fill {
		top: 12%;
		left: -22%;
		width: 62%;
		height: 72%;
		background: radial-gradient(circle at 50% 50%, var(--wash-secondary), transparent 70%);
		animation: cadence-drift-alt calc(var(--motion-duration-ambient) * 1.45) ease-in-out infinite;
	}

	/* A wide, shallow pool along the bottom edge. It is what stops a long page
	   from fading into an undifferentiated black below the fold. */
	.ambient__floor {
		position: absolute;
		inset: auto -10% -30% -10%;
		height: 58%;
		background: var(--wash-pool);
		filter: blur(70px);
	}

	/* The one object in the light: a soft indigo sphere, mostly out of frame, so
	   the page reads as a composition with something in it rather than a wash. */
	.ambient__orb {
		position: absolute;
		top: -14%;
		right: 4%;
		width: clamp(280px, 34vw, 560px);
		aspect-ratio: 1;
		border-radius: 50%;
		background: var(--wash-orb);
		filter: blur(18px);
		opacity: var(--wash-orb-opacity);
		animation: cadence-float calc(var(--motion-duration-ambient) * 0.75) ease-in-out infinite;
		will-change: transform;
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
		filter: blur(60px);
		opacity: 0.6;
	}

	.ambient--panel .ambient__floor,
	.ambient--panel .ambient__grain {
		display: none;
	}
</style>
