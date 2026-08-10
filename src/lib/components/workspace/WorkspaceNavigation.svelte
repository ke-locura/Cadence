<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import ListTree from '@lucide/svelte/icons/list-tree';
	import Users from '@lucide/svelte/icons/users';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import StickyNote from '@lucide/svelte/icons/sticky-note';
	import History from '@lucide/svelte/icons/history';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import Timer from '@lucide/svelte/icons/timer';
	import Settings from '@lucide/svelte/icons/settings';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import WorkspaceHomeButton from './WorkspaceHomeButton.svelte';
	import type { WorkspaceState, WorkspaceView } from '$lib/stores/workspace-store.svelte';

	interface Props {
		workspace: WorkspaceState;
		onnavigate?: () => void;
		onhome?: () => void | Promise<void>;
	}

	let { workspace, onnavigate, onhome }: Props = $props();

	interface NavItem {
		view: WorkspaceView;
		label: string;
		icon: typeof FileText;
	}

	const items: NavItem[] = [
		{ view: 'script', label: 'Script', icon: FileText },
		{ view: 'outline', label: 'Outline', icon: ListTree },
		{ view: 'characters', label: 'Characters', icon: Users },
		{ view: 'locations', label: 'Locations', icon: MapPin },
		{ view: 'notes', label: 'Notes', icon: StickyNote },
		{ view: 'history', label: 'History', icon: History },
		{ view: 'statistics', label: 'Statistics', icon: ChartColumn },
		{ view: 'runtime', label: 'Runtime', icon: Timer }
	];

	function select(view: WorkspaceView): void {
		workspace.selectView(view);
		onnavigate?.();
	}

	function openSettings(): void {
		workspace.openSettings();
		onnavigate?.();
	}
</script>

<div class="wsnav">
	<div class="wsnav__brand">
		<Wordmark size="md" decorative />
	</div>
	{#if onhome}
		<div class="wsnav__home">
			<WorkspaceHomeButton onclick={onhome} />
		</div>
	{/if}

	{#if workspace.writingMode === 'bound'}
		<nav class="wsnav__nav" aria-label="Workspace">
			<ul class="wsnav__list">
				{#each items as item (item.view)}
					<li>
						<button
							type="button"
							class="wsnav__item"
							class:is-active={workspace.activeView === item.view}
							aria-current={workspace.activeView === item.view ? 'page' : undefined}
							onclick={() => select(item.view)}
						>
							<item.icon size={18} aria-hidden="true" />
							<span>{item.label}</span>
						</button>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}

	<div class="wsnav__footer">
		<button type="button" class="wsnav__item" onclick={openSettings}>
			<Settings size={18} aria-hidden="true" />
			<span>Project Settings</span>
		</button>
	</div>
</div>

<style>
	.wsnav {
		display: flex;
		flex-direction: column;
		height: 100%;
		padding: var(--space-5) var(--space-3) var(--space-4);
		background: color-mix(in srgb, var(--color-surface-1) 46%, transparent);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
	}

	.wsnav__brand {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: 0 var(--space-2);
		margin-bottom: var(--space-8);
	}

	.wsnav__home {
		margin: calc(-1 * var(--space-3)) var(--space-2) var(--space-4);
	}

	.wsnav__nav {
		flex: 1;
	}

	.wsnav__list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	/* Same pill language as the global rail, so the two navigations read as one
	   system seen from two rooms. */
	.wsnav__item {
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

	.wsnav__item:hover {
		background: color-mix(in srgb, var(--color-surface-2) 70%, transparent);
		color: var(--color-text-primary);
		transform: translateX(2px);
	}

	.wsnav__item.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 26%, transparent);
		border: 1px solid color-mix(in srgb, var(--color-indigo-soft) 32%, transparent);
		padding: 0 calc(var(--space-4) - 1px);
		color: var(--color-accent-bright);
		box-shadow: var(--glow-accent);
	}

	:global([data-theme='light']) .wsnav__item.is-active {
		background: color-mix(in srgb, var(--color-indigo-core) 9%, transparent);
		border-color: color-mix(in srgb, var(--color-indigo-core) 22%, transparent);
		color: var(--color-accent);
	}

	.wsnav__item.is-active::before {
		content: '';
		position: absolute;
		right: var(--space-4);
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--color-accent-bright);
		box-shadow: 0 0 10px var(--color-accent);
	}

	.wsnav__footer {
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border-subtle);
	}
</style>
