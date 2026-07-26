<script lang="ts">
	import { page } from '$app/state';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
	import Icon, { type IconName } from '$lib/components/ui/Icon.svelte';
	import { activeGlobalNav, globalNav, homeRoute, type GlobalNavId } from '$lib/navigation/routes';

	interface Props {
		onNavigate?: (id: GlobalNavId) => void;
	}

	let { onNavigate }: Props = $props();

	const icons: Record<GlobalNavId, IconName> = {
		home: 'projects',
		projects: 'projects',
		new: 'plus',
		import: 'plus'
	};

	// Destinations come from the registry, which can only name routes that exist,
	// so the sidebar cannot grow a control that goes nowhere.
	const items = $derived(globalNav());
	const active = $derived(activeGlobalNav(page.url.pathname));
</script>

<div class="sidebar">
	<a class="sidebar__brand" href={homeRoute()} aria-label="Cadence home">
		<CadenceLogo size="compact" decorative />
		<span class="wordmark__text">Cadence</span>
	</a>

	<nav class="sidebar__nav" aria-label="Primary">
		<ul class="nav">
			{#each items as item (item.id)}
				<li>
					<a
						href={item.path}
						class={['nav__item', active === item.id && 'is-active']}
						aria-current={active === item.id ? 'page' : undefined}
						onclick={() => onNavigate?.(item.id)}
					>
						<Icon name={icons[item.id]} />
						<span>{item.label}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		height: 100%;
		padding: var(--space-6) var(--space-4);
		background: var(--color-surface-1);
	}

	.sidebar__brand {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: 0 var(--space-2);
		margin-bottom: var(--space-8);
		color: inherit;
	}

	.wordmark__text {
		font-weight: 600;
		font-size: 1.0625rem;
		letter-spacing: -0.03em;
		color: var(--color-text-primary);
	}

	.sidebar__nav {
		flex: 1;
	}

	.nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.nav__item {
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
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.nav__item:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.nav__item.is-active {
		background: color-mix(in srgb, var(--color-accent) 15%, transparent);
		color: var(--color-accent-bright);
	}
</style>
