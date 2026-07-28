<script lang="ts">
	import {
		FileText,
		ListTree,
		Users,
		MapPin,
		StickyNote,
		History,
		BarChart3,
		Settings
	} from '@lucide/svelte';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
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
		{ view: 'statistics', label: 'Statistics', icon: BarChart3 }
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
		<CadenceLogo size="compact" decorative />
		<span class="wordmark__text">Cadence</span>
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
		background: color-mix(in srgb, var(--color-surface-1) 94%, var(--color-background));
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

	.wordmark__text {
		font-weight: 600;
		font-size: 1rem;
		letter-spacing: -0.03em;
		color: var(--color-text-primary);
	}

	.wsnav__nav {
		flex: 1;
	}

	.wsnav__list {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.wsnav__item {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: 44px;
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

	.wsnav__item:hover {
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		transform: translateX(2px);
	}

	.wsnav__item.is-active {
		background: color-mix(in srgb, var(--color-accent) 14%, var(--color-surface-2));
		color: var(--color-accent-bright);
	}

	.wsnav__item.is-active::before {
		content: '';
		position: absolute;
		left: -3px;
		top: 10px;
		bottom: 10px;
		width: 3px;
		border-radius: 999px;
		background: var(--color-accent);
	}

	.wsnav__footer {
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border-subtle);
	}
</style>
