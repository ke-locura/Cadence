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
	import Compass from '@lucide/svelte/icons/compass';
	import Package from '@lucide/svelte/icons/package';
	import Network from '@lucide/svelte/icons/network';
	import Waypoints from '@lucide/svelte/icons/waypoints';
	import Activity from '@lucide/svelte/icons/activity';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import Spline from '@lucide/svelte/icons/spline';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import Search from '@lucide/svelte/icons/search';
	import Stethoscope from '@lucide/svelte/icons/stethoscope';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import WorkspaceHomeButton from './WorkspaceHomeButton.svelte';
	import type { WorkspaceState, WorkspaceView } from '$lib/stores/workspace-store.svelte';
	import type { StoryDeckView } from '$lib/workspace/schema';

	/**
	 * The workspace navigation.
	 *
	 * Cadence has grown from eight panels to nineteen surfaces, and nineteen flat
	 * links would be a wall. So they are grouped by what a writer is doing -
	 * writing, developing, revising, analysing - and every group except the one
	 * they are in can be folded away.
	 *
	 * Which groups are open is remembered per person, not per project, because it
	 * describes how someone works rather than anything about the screenplay. It
	 * lives in localStorage for that reason, and a browser that refuses to store
	 * it simply gets the defaults.
	 */

	interface Props {
		workspace: WorkspaceState;
		onnavigate?: () => void;
		onhome?: () => void | Promise<void>;
	}

	let { workspace, onnavigate, onhome }: Props = $props();

	type Destination =
		| { kind: 'panel'; view: WorkspaceView }
		| { kind: 'deck'; view: StoryDeckView };

	interface NavItem {
		id: string;
		label: string;
		icon: typeof FileText;
		destination: Destination;
	}

	interface NavGroup {
		id: string;
		label: string;
		items: NavItem[];
	}

	const groups: NavGroup[] = [
		{
			id: 'write',
			label: 'Write',
			items: [
				{ id: 'script', label: 'Script', icon: FileText, destination: { kind: 'panel', view: 'script' } },
				{ id: 'outline', label: 'Outline', icon: ListTree, destination: { kind: 'panel', view: 'outline' } },
				{ id: 'context', label: 'Context', icon: Compass, destination: { kind: 'panel', view: 'context' } },
				{ id: 'characters', label: 'Characters', icon: Users, destination: { kind: 'panel', view: 'characters' } },
				{ id: 'locations', label: 'Locations', icon: MapPin, destination: { kind: 'panel', view: 'locations' } },
				{ id: 'props', label: 'Props', icon: Package, destination: { kind: 'panel', view: 'props' } }
			]
		},
		{
			id: 'develop',
			label: 'Develop',
			items: [
				{ id: 'graph', label: 'Story Graph', icon: Network, destination: { kind: 'deck', view: 'graph' } },
				{ id: 'threads', label: 'Story Threads', icon: Spline, destination: { kind: 'deck', view: 'threads' } },
				{ id: 'dependencies', label: 'Dependencies', icon: Waypoints, destination: { kind: 'deck', view: 'dependencies' } },
				{ id: 'timeline', label: 'Timeline', icon: CalendarRange, destination: { kind: 'deck', view: 'timeline' } }
			]
		},
		{
			id: 'revise',
			label: 'Revise',
			items: [
				{ id: 'branches', label: 'Branches', icon: GitBranch, destination: { kind: 'deck', view: 'branches' } },
				{ id: 'history', label: 'History', icon: History, destination: { kind: 'panel', view: 'history' } },
				{ id: 'notes', label: 'Notes', icon: StickyNote, destination: { kind: 'panel', view: 'notes' } }
			]
		},
		{
			id: 'analyze',
			label: 'Analyse',
			items: [
				{ id: 'query', label: 'Story Inspector', icon: Search, destination: { kind: 'deck', view: 'query' } },
				{ id: 'pacing', label: 'Pacing', icon: Activity, destination: { kind: 'deck', view: 'pacing' } },
				{ id: 'runtime', label: 'Runtime', icon: Timer, destination: { kind: 'panel', view: 'runtime' } },
				{ id: 'statistics', label: 'Statistics', icon: ChartColumn, destination: { kind: 'panel', view: 'statistics' } },
				{ id: 'health', label: 'Story Health', icon: Stethoscope, destination: { kind: 'deck', view: 'health' } }
			]
		}
	];

	const STORAGE_KEY = 'cadence:nav-groups';
	const DEFAULT_OPEN = ['write', 'develop'];

	function readOpen(): string[] {
		if (typeof localStorage === 'undefined') return DEFAULT_OPEN;
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) return DEFAULT_OPEN;
			const parsed: unknown = JSON.parse(raw);
			if (!Array.isArray(parsed)) return DEFAULT_OPEN;
			return parsed.filter((value): value is string => typeof value === 'string');
		} catch {
			return DEFAULT_OPEN;
		}
	}

	let open = $state<string[]>(readOpen());

	function toggleGroup(id: string): void {
		open = open.includes(id) ? open.filter((entry) => entry !== id) : [...open, id];
		try {
			localStorage?.setItem(STORAGE_KEY, JSON.stringify(open));
		} catch {
			// A browser that will not store a preference still shows the navigation.
		}
	}

	function isActive(item: NavItem): boolean {
		return item.destination.kind === 'deck'
			? workspace.deckView === item.destination.view
			: workspace.deckView === null && workspace.activeView === item.destination.view;
	}

	function go(item: NavItem): void {
		if (item.destination.kind === 'deck') {
			workspace.openDeck(item.destination.view);
		} else {
			workspace.closeDeck();
			if (item.destination.view === 'script') workspace.closeInspector();
			else workspace.selectView(item.destination.view);
		}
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
			{#each groups as group (group.id)}
				{@const expanded = open.includes(group.id)}
				<section class="group">
					<button
						type="button"
						class="group__head"
						aria-expanded={expanded}
						onclick={() => toggleGroup(group.id)}
					>
						<ChevronRight
							size={13}
							aria-hidden="true"
							class={expanded ? 'group__chevron is-open' : 'group__chevron'}
						/>
						<span>{group.label}</span>
					</button>
					{#if expanded}
						<ul class="wsnav__list">
							{#each group.items as item (item.id)}
								<li>
									<button
										type="button"
										class="wsnav__item"
										class:is-active={isActive(item)}
										aria-current={isActive(item) ? 'page' : undefined}
										onclick={() => go(item)}
									>
										<item.icon size={17} aria-hidden="true" />
										<span>{item.label}</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/each}
		</nav>
	{/if}

	<div class="wsnav__footer">
		<button type="button" class="wsnav__item" onclick={openSettings}>
			<Settings size={17} aria-hidden="true" />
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
		margin-bottom: var(--space-6);
	}

	.wsnav__home {
		margin: calc(-1 * var(--space-3)) var(--space-2) var(--space-4);
	}

	.wsnav__nav {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
	}

	.group + .group {
		margin-top: var(--space-3);
	}

	.group__head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: var(--space-1) var(--space-3);
		border-radius: var(--radius-sm);
		background: transparent;
		font-size: 0.5625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.1em;
		color: var(--color-text-muted);
		text-align: left;
	}

	.group__head:hover {
		color: var(--color-text-secondary);
	}

	:global(.group__chevron) {
		transition: transform var(--motion-duration-fast) var(--motion-ease-standard);
	}

	:global(.group__chevron.is-open) {
		transform: rotate(90deg);
	}

	.wsnav__list {
		display: flex;
		flex-direction: column;
		gap: 1px;
		margin-top: var(--space-1);
	}

	/* Same pill language as the global rail, so the two navigations read as one
	   system seen from two rooms. */
	.wsnav__item {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: 38px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		font-size: 0.8125rem;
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
