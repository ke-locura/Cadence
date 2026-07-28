<script lang="ts">
	import { page } from '$app/state';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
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
		<CadenceLogo size="compact" decorative />
		<span class="brand-copy">
			<strong>Cadence</strong>
			<small>Writing desk</small>
		</span>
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
		<span class="sidebar__mode">Local-first - always yours</span>
		<ThemeToggle />
	</div>
</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		height: 100%;
		padding: var(--space-6) var(--space-3) var(--space-4);
		background: color-mix(in srgb, var(--color-surface-1) 92%, var(--color-background));
	}

	.sidebar__brand {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: 0 var(--space-2);
		margin-bottom: var(--space-10);
		color: inherit;
	}

	.brand-copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.brand-copy strong {
		font-size: 1.05rem;
		font-weight: 650;
		letter-spacing: -0.035em;
	}

	.brand-copy small {
		font-size: 0.65rem;
		letter-spacing: 0.02em;
		color: var(--color-text-muted);
	}

	.sidebar__nav {
		flex: 1;
	}

	.sidebar__label {
		padding: 0 var(--space-3) var(--space-2);
		font-size: 0.65rem;
		font-weight: 650;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.nav__item {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: 40px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-md);
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--color-text-secondary);
		text-align: left;
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-enter),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.nav__item:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		transform: translateX(2px);
	}

	.nav__item.is-active {
		background: color-mix(in srgb, var(--color-accent) 14%, var(--color-surface-2));
		color: var(--color-accent-bright);
	}

	.nav__item.is-active::before {
		content: '';
		position: absolute;
		left: -3px;
		top: 9px;
		bottom: 9px;
		width: 3px;
		border-radius: 999px;
		background: var(--color-accent);
		box-shadow: 0 0 14px color-mix(in srgb, var(--color-accent) 65%, transparent);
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
