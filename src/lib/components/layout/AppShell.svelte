<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import AmbientField from '$lib/components/motion/AmbientField.svelte';

	interface Props {
		sidebar: Snippet<[{ close: () => void }]>;
		children: Snippet<[{ openMenu: () => void }]>;
		/**
		 * The lit orb behind the shell.
		 *
		 * `AmbientField` describes it as belonging to hero surfaces only, and Home
		 * is deliberately no longer one: it is a desk, and a desk does not need a
		 * light source in the corner of it. Left on by default so every other route
		 * keeps the room it has always had.
		 */
		orb?: boolean;
	}

	let { sidebar, children, orb = true }: Props = $props();

	let menuOpen = $state(false);
	let drawerPanel = $state<HTMLDivElement>();
	let menuTrigger: HTMLElement | null = null;

	function openMenu(): void {
		menuTrigger = document.activeElement as HTMLElement | null;
		menuOpen = true;
		queueMicrotask(() => drawerPanel?.querySelector<HTMLElement>('button, a[href]')?.focus());
	}

	function closeMenu(): void {
		menuOpen = false;
		queueMicrotask(() => {
			if (menuTrigger?.isConnected) menuTrigger.focus();
		});
	}

	const noop = () => {};

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && menuOpen) {
			event.preventDefault();
			closeMenu();
		}
	}

	function onDrawerKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Tab' || !drawerPanel) return;
		const focusable = Array.from(
			drawerPanel.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
			)
		);
		if (focusable.length === 0) return;
		const first = focusable[0];
		const last = focusable.at(-1);
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}

	$effect(() => {
		document.body.style.overflow = menuOpen ? 'hidden' : '';
		return () => {
			document.body.style.overflow = '';
		};
	});
</script>

<svelte:window onkeydown={onKeydown} />

<div class="shell">
	<!-- One room for the whole shell, so the light falls behind the rail as well
	     as the page and the two read as a single space. -->
	<AmbientField {orb} />

	<aside class="shell__sidebar">
		{@render sidebar({ close: noop })}
	</aside>

	<div class="shell__main">
		{@render children({ openMenu })}
	</div>
</div>

{#if menuOpen}
	<div class="drawer">
		<button type="button" class="drawer__backdrop" aria-label="Close navigation" onclick={closeMenu}
		></button>
		<div
			bind:this={drawerPanel}
			class="drawer__panel"
			role="dialog"
			aria-modal="true"
			aria-label="Navigation"
			tabindex="-1"
			onkeydown={onDrawerKeydown}
		>
			<div class="drawer__close">
				<IconButton label="Close navigation" onclick={closeMenu}>
					<Icon name="close" size={18} />
				</IconButton>
			</div>
			{@render sidebar({ close: closeMenu })}
		</div>
	</div>
{/if}

<style>
	.shell {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: 1fr;
		min-height: 100vh;
		background: var(--color-background);
	}

	.shell__sidebar {
		display: none;
	}

	.shell__main {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	@media (min-width: 1024px) {
		.shell {
			grid-template-columns: 232px 1fr;
		}

		.shell__sidebar {
			display: block;
			border-right: 1px solid color-mix(in srgb, var(--color-border-subtle) 70%, transparent);
			position: sticky;
			top: 0;
			z-index: 1;
			height: 100vh;
		}
	}

	.drawer {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: flex;
	}

	.drawer__backdrop {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / 55%);
		border: 0;
	}

	.drawer__panel {
		position: relative;
		width: min(280px, 82vw);
		height: 100%;
		border-right: 1px solid var(--color-border-default);
		box-shadow: var(--shadow-panel);
		background: var(--color-surface-1);
		animation: cadence-navigation-enter var(--motion-duration-panel) var(--motion-ease-enter);
	}

	.drawer__backdrop {
		animation: cadence-backdrop-enter var(--motion-duration-standard) var(--motion-ease-enter);
	}

	.drawer__close {
		position: absolute;
		top: var(--space-4);
		right: var(--space-3);
		z-index: 1;
	}

	@keyframes cadence-navigation-enter {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(0);
		}
	}

	@keyframes cadence-backdrop-enter {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
</style>
