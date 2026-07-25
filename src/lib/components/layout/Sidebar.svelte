<script lang="ts">
	import { resolve } from '$app/paths';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
	import Icon, { type IconName } from '$lib/components/ui/Icon.svelte';

	interface NavItem {
		id: string;
		label: string;
		icon: IconName;
		path: '/' | '/new';
	}

	interface Props {
		active: string;
		onNavigate?: (id: string) => void;
	}

	let { active, onNavigate }: Props = $props();

	const primary: NavItem[] = [
		{ id: 'projects', label: 'Projects', icon: 'projects', path: '/' },
		{ id: 'new', label: 'New Project', icon: 'plus', path: '/new' }
	];
</script>

{#snippet navList(items: NavItem[])}
	<ul class="nav">
		{#each items as item (item.id)}
			<li>
				<a
					href={resolve(item.path)}
					class={['nav__item', active === item.id && 'is-active']}
					aria-current={active === item.id ? 'page' : undefined}
					onclick={() => onNavigate?.(item.id)}
				>
					<Icon name={item.icon} />
					<span>{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<div class="sidebar">
	<div class="sidebar__brand">
		<CadenceLogo size="compact" decorative />
		<span class="wordmark__text">Cadence</span>
	</div>

	<nav class="sidebar__nav" aria-label="Primary">
		{@render navList(primary)}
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
