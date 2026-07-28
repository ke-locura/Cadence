<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
	import ThemeToggle from '$lib/components/ui/ThemeToggle.svelte';
	import { homeRoute } from '$lib/navigation/routes';

	interface Props {
		title: string;
		search?: string;
		onMenu?: () => void;
		onNewProject?: () => void;
		newProjectDisabled?: boolean;
	}

	let {
		title,
		search = $bindable(''),
		onMenu,
		onNewProject,
		newProjectDisabled = false
	}: Props = $props();
</script>

<header class="topbar">
	<div class="topbar__lead">
		<span class="topbar__menu">
			<IconButton label="Open navigation" onclick={() => onMenu?.()}>
				<Icon name="menu" size={20} />
			</IconButton>
		</span>
		<a class="topbar__logo" href={homeRoute()} aria-label="Cadence home">
			<CadenceLogo size="compact" decorative />
		</a>
		<h1 class="topbar__title">{title}</h1>
	</div>

	<div class="topbar__search">
		<Input label="Search projects" hideLabel placeholder="Search projects" bind:value={search}>
			{#snippet leading()}
				<Icon name="search" size={16} />
			{/snippet}
		</Input>
	</div>

	<div class="topbar__actions">
		<ThemeToggle />
		<Button size="md" onclick={() => onNewProject?.()} disabled={newProjectDisabled}>
			<Icon name="plus" size={16} />
			<span class="topbar__new-label">New project</span>
		</Button>
	</div>
</header>

<style>
	.topbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-4) clamp(var(--space-4), 4vw, var(--space-8));
		border-bottom: 1px solid var(--color-border-subtle);
		background: color-mix(in srgb, var(--color-background) 86%, transparent);
		backdrop-filter: blur(14px);
	}

	.topbar__lead {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.topbar__menu {
		display: inline-flex;
	}

	.topbar__logo {
		display: inline-flex;
	}

	.topbar__title {
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.topbar__search {
		flex: 1 1 220px;
		min-width: 0;
		max-width: 420px;
	}

	.topbar__actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
	}

	/* The drawer trigger only appears once the persistent sidebar is hidden. */
	@media (min-width: 1024px) {
		.topbar__menu,
		.topbar__logo {
			display: none;
		}
	}

	@media (max-width: 520px) {
		.topbar__new-label {
			display: none;
		}
	}
</style>
