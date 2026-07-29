<script lang="ts">
	import { onMount } from 'svelte';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';

	type Theme = 'dark' | 'light';

	let theme = $state<Theme>('dark');
	let ready = $state(false);

	function applyTheme(next: Theme): void {
		theme = next;
		document.documentElement.dataset.theme = next;
		document.documentElement.style.colorScheme = next;
		const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		meta?.setAttribute('content', next === 'light' ? '#f6f1e9' : '#0b0a0e');
		localStorage.setItem('cadence-theme', next);
	}

	onMount(() => {
		const stored = localStorage.getItem('cadence-theme');
		const preferred = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
		applyTheme(stored === 'light' || stored === 'dark' ? stored : preferred);
		ready = true;
	});

	function toggle(): void {
		applyTheme(theme === 'dark' ? 'light' : 'dark');
	}
</script>

<button
	type="button"
	class="theme-toggle"
	aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
	title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
	disabled={!ready}
	onclick={toggle}
>
	{#if theme === 'dark'}
		<Sun size={16} strokeWidth={1.8} aria-hidden="true" />
	{:else}
		<Moon size={16} strokeWidth={1.8} aria-hidden="true" />
	{/if}
</button>

<style>
	.theme-toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border: 1px solid var(--color-border-subtle);
		border-radius: 999px;
		color: var(--color-text-secondary);
		background: color-mix(in srgb, var(--color-surface-2) 78%, transparent);
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-enter),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.theme-toggle:hover:not(:disabled) {
		transform: translateY(-1px);
		border-color: var(--color-accent-muted);
		color: var(--color-accent-bright);
		background: var(--color-surface-3);
	}

	.theme-toggle:disabled {
		opacity: 0;
	}
</style>
