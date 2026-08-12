<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	The doc comments, prop names and anchor semantics are verbatim from the SSR
	region in lib__components__ui__LinkButton.svelte. The styling is NOT.

	The recovered component renders `cds-control` classes from `ui/control.ts`,
	which belongs to a design-system generation this tree does not have: those
	controls are rounded rectangles (`--control-radius-md: var(--radius-sm)`),
	while the committed Indigo work states that every control in the product is a
	pill. Importing the recovered control system would put two visual languages on
	one page, so this component keeps its own class namespace and scoped styles -
	the same pattern `IconButton` already follows - and mirrors `Button`'s pill.

	Dropped with the control system, deliberately rather than faked: `icon`,
	`iconComponent`, `trailing` and `iconOnly`, whose sizing came from
	`CONTROL_ICON_SIZE`. No call site in the recovered routes uses them.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import type { ResolvedPathname } from '$app/types';

	/**
	 * A control that navigates.
	 *
	 * The same metrics, press, hover, focus ring and no-wrap behaviour as
	 * `Button`, on an anchor. That distinction is not cosmetic: a destination
	 * belongs in an `href` so that middle-click opens a tab, Enter works, the
	 * browser shows where it goes, and Back returns from it. Routing a
	 * navigation through a click handler takes all four away.
	 *
	 * Reach for this whenever a control's job is "go somewhere". `Button` is for
	 * controls that do something.
	 */

	type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
	type Size = 'sm' | 'md' | 'lg';

	interface Props extends Omit<HTMLAnchorAttributes, 'href'> {
		/**
		 * A destination from `$lib/navigation/routes`.
		 *
		 * Typed as `ResolvedPathname` rather than `string`, which is the same
		 * guarantee `svelte/no-navigation-without-resolve` exists to enforce, moved
		 * from the lint to the type system: the registry can only name routes that
		 * exist, so a caller cannot hand this a path that goes nowhere.
		 */
		href: ResolvedPathname;
		variant?: Variant;
		size?: Size;
		/** Accessible name, when the label alone would not be one. */
		label?: string;
		block?: boolean;
		children: Snippet;
	}

	let {
		href,
		variant = 'secondary',
		size = 'md',
		label,
		block = false,
		class: className,
		children,
		...rest
	}: Props = $props();
</script>

<a
	{href}
	class={['lbtn', `lbtn--${variant}`, `lbtn--${size}`, block && 'lbtn--block', className]}
	title={label ?? rest.title}
	{...rest}
>
	<span class="lbtn__label">{@render children()}</span>
</a>

<style>
	/* Mirrors `Button`. Every control in the product is a pill; an anchor that
	   navigates is still a control and must not read as a link in a sentence. */
	.lbtn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--radius-full);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.012em;
		white-space: nowrap;
		text-decoration: none;
		isolation: isolate;
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-spring),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.lbtn__label {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.lbtn:hover {
		transform: translateY(-1px);
	}

	.lbtn:active {
		transform: translateY(1px) scale(0.985);
		transition-duration: var(--motion-duration-instant);
	}

	.lbtn--block {
		display: flex;
		width: 100%;
	}

	.lbtn--sm {
		height: 38px;
		padding: 0 var(--space-5);
		font-size: var(--text-sm);
	}

	.lbtn--md {
		height: 46px;
		padding: 0 var(--space-6);
		font-size: var(--text-base);
	}

	.lbtn--lg {
		height: 56px;
		padding: 0 var(--space-10);
		font-size: var(--text-md);
	}

	.lbtn--primary {
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		color: #fff;
		border-color: color-mix(in srgb, var(--color-indigo-soft) 42%, transparent);
		box-shadow: var(--elevation-2), var(--glow-action), var(--sheen-strong);
	}

	.lbtn--primary:hover {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 68%, transparent);
		box-shadow: var(--elevation-3), var(--glow-action-hover), var(--sheen-strong);
	}

	.lbtn--secondary {
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
		color: var(--color-text-primary);
		border-color: var(--color-border-default);
		box-shadow: var(--elevation-1), var(--sheen);
	}

	.lbtn--secondary:hover {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 42%, var(--color-border-strong));
		background: color-mix(in srgb, var(--color-indigo-core) 14%, var(--glass-surface));
		box-shadow: var(--elevation-2), var(--sheen);
	}

	.lbtn--ghost {
		background: transparent;
		color: var(--color-text-secondary);
	}

	.lbtn--ghost:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.lbtn--danger {
		background: transparent;
		color: var(--color-danger);
		border-color: color-mix(in srgb, var(--color-danger) 38%, transparent);
	}

	.lbtn--danger:hover {
		background: color-mix(in srgb, var(--color-danger) 14%, transparent);
		border-color: color-mix(in srgb, var(--color-danger) 62%, transparent);
	}

	@media (pointer: coarse) {
		.lbtn--sm {
			height: 44px;
		}
	}
</style>
