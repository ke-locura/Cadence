<script lang="ts">
	/**
	 * A miniature screenplay page writing itself: slugline, action lines, a
	 * character cue, and a blinking caret. It is the product's whole promise
	 * drawn in CSS, used wherever an empty surface invites the first page.
	 *
	 * Decorative only, and built entirely from child elements, which the
	 * reduced-motion rules stop through `.motion-ambient *`.
	 */

	interface Props {
		size?: 'md' | 'lg';
	}

	let { size = 'md' }: Props = $props();
</script>

<div class={['scene', `scene--${size}`, 'motion-ambient']} aria-hidden="true">
	<span class="scene__halo"></span>
	<div class="scene__page">
		<span class="scene__slug"></span>
		<span class="scene__line" style="--line:0; --w:82%"></span>
		<span class="scene__line" style="--line:1; --w:64%"></span>
		<span class="scene__line scene__line--cue" style="--line:2; --w:34%"></span>
		<span class="scene__line" style="--line:3; --w:58%"></span>
		<span class="scene__line" style="--line:4; --w:71%"></span>
		<span class="scene__caret"></span>
	</div>
</div>

<style>
	.scene {
		position: relative;
		flex: none;
		display: grid;
		place-items: center;
		width: 128px;
		height: 148px;
	}

	.scene--lg {
		width: 156px;
		height: 176px;
	}

	.scene__halo {
		position: absolute;
		inset: -18%;
		border-radius: 50%;
		background: radial-gradient(
			circle,
			color-mix(in srgb, var(--color-accent) 22%, transparent),
			transparent 68%
		);
		animation: cadence-pulse-ring 4.2s var(--motion-ease-standard) infinite;
	}

	.scene__page {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 9px;
		width: 75%;
		height: 84%;
		padding: 14px 12px;
		border: 1px solid var(--color-border-default);
		border-radius: 8px;
		background: var(--color-surface-2);
		box-shadow: var(--elevation-2), var(--sheen);
		transform: rotate(-3deg);
	}

	.scene__slug {
		width: 52%;
		height: 5px;
		border-radius: 3px;
		background: color-mix(in srgb, var(--color-accent) 65%, var(--color-text-muted));
	}

	/* Each line types itself in on its own offset, so the page rewrites in
	   waves rather than snapping blank all at once. */
	.scene__line {
		width: var(--w);
		height: 5px;
		border-radius: 3px;
		background: var(--color-surface-3);
		transform-origin: left center;
		animation: scene-type 5.4s var(--motion-ease-enter) infinite;
		animation-delay: calc(var(--line) * 0.42s);
	}

	.scene__line--cue {
		margin-left: 26%;
		background: color-mix(in srgb, var(--color-accent) 35%, var(--color-surface-3));
	}

	.scene__caret {
		width: 5px;
		height: 7px;
		border-radius: 2px;
		background: var(--color-accent-bright);
		animation: scene-caret 1.1s steps(2, jump-none) infinite;
	}

	@keyframes scene-type {
		0% {
			transform: scaleX(0);
		}
		12%,
		100% {
			transform: scaleX(1);
		}
	}

	@keyframes scene-caret {
		to {
			opacity: 0;
		}
	}
</style>
