<script lang="ts">
	import { page } from '$app/state';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import ThemeToggle from '$lib/components/ui/ThemeToggle.svelte';
	import { activeGlobalNav, globalNav, homeRoute } from '$lib/navigation/routes';

	interface Props {
		onNavigate?: () => void;
	}

	let { onNavigate }: Props = $props();

	// Destinations come from the registry, which can only name routes that exist,
	// so the sidebar cannot grow a control that goes nowhere.
	const items = $derived(globalNav());
	const active = $derived(activeGlobalNav(page.url.pathname));
</script>

<div class="sidebar">
	<a class="sidebar__brand" href={homeRoute()} aria-label="Cadence home">
		<Wordmark size="lg" decorative />
		<small class="sidebar__tagline">Writing desk</small>
	</a>

	<nav class="sidebar__nav" aria-label="Primary">
		<p class="sidebar__label">Workspace</p>
		<ul class="nav">
			{#each items as item (item.id)}
				<li>
					<a
						href={item.path}
						class={['nav__item', active === item.id && 'is-active']}
						aria-current={active === item.id ? 'page' : undefined}
						onclick={() => onNavigate?.()}
					>
						<Icon name={item.icon} />
						<span>{item.label}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	<div class="sidebar__footer">
		<span class="sidebar__mode">Local-first. Always yours.</span>
		<ThemeToggle />
	</div>
</div>

<style>
	/* The rail should not compete with the page. It is nearly transparent, with
	   the ambient light passing through it, and earns its separation from a
	   hairline rather than a slab of surface colour. */
	.sidebar {
		display: flex;
		flex-direction: column;
		height: 100%;
		padding: var(--space-8) var(--space-4) var(--space-5);
		background: color-mix(in srgb, var(--color-surface-1) 42%, transparent);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
	}

	.sidebar__brand {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: 0 var(--space-2);
		margin-bottom: var(--space-12);
		color: inherit;
	}

	.sidebar__tagline {
		padding-left: 2.1em;
		font-size: 0.625rem;
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.sidebar__nav {
		flex: 1;
	}

	.sidebar__label {
		padding: 0 var(--space-3) var(--space-4);
		font-size: 0.625rem;
		font-weight: 650;
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
		opacity: 0.7;
	}

	.nav {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.nav__item {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: 44px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--color-text-muted);
		text-align: left;
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-enter),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.nav__item :global(svg) {
		transition: transform var(--motion-duration-standard) var(--motion-ease-spring);
	}

	.nav__item:hover {
		background: color-mix(in srgb, var(--color-surface-2) 70%, transparent);
		color: var(--color-text-primary);
		transform: translateX(2px);
	}

	.nav__item:hover :global(svg) {
		transform: translateX(2px) scale(1.08);
	}

	.nav__item:active {
		transform: translateX(2px) scale(0.98);
		transition-duration: var(--motion-duration-instant);
	}

	/* Active is a lit pill rather than a filled block: a hairline of indigo, a
	   breath of its light inside, and the label brought up to full strength. */
	.nav__item.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 26%, transparent);
		border: 1px solid color-mix(in srgb, var(--color-indigo-soft) 32%, transparent);
		padding: 0 calc(var(--space-4) - 1px);
		color: var(--color-accent-bright);
		box-shadow: var(--glow-accent);
	}

	/* On paper the same 26% fill turns the pill into a lavender slab, so the
	   active state is carried by a tint and the ink instead. */
	:global([data-theme='light']) .nav__item.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 9%, transparent);
		border-color: color-mix(in srgb, var(--color-indigo-core) 22%, transparent);
		color: var(--color-accent);
	}

	.nav__item.is-active :global(svg) {
		transform: scale(1.05);
	}

	/* The dot arrives when the destination does, so switching sections visibly
	   answers the click. */
	.nav__item.is-active::before {
		content: '';
		position: absolute;
		right: var(--space-4);
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--color-accent-bright);
		box-shadow: 0 0 10px var(--color-accent);
		animation: nav-indicator var(--motion-duration-panel) var(--motion-ease-spring) backwards;
	}

	@keyframes nav-indicator {
		from {
			transform: scale(0.2);
			opacity: 0;
		}
	}

	.sidebar__footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-2) 0;
		border-top: 1px solid var(--color-border-subtle);
	}

	.sidebar__mode {
		max-width: 125px;
		font-size: 0.68rem;
		line-height: 1.35;
		color: var(--color-text-muted);
	}
</style>
