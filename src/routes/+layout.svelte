<script lang="ts">
	import { onNavigate } from '$app/navigation';
	import './layout.css';
	import icon from '$lib/assets/icon.png';
	import '$lib/styles/globals.css';
	import '$lib/styles/typography.css';
	import '$lib/styles/theme.css';
	import '$lib/styles/tokens.css';
	import '$lib/styles/motion.css';
	import '$lib/styles/screenplay.css';

	let { children } = $props();

	onNavigate((navigation) => {
		if (
			typeof document === 'undefined' ||
			!document.startViewTransition ||
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			return;
		}

		return new Promise<void>((resolve) => {
			try {
				const transition = document.startViewTransition!(async () => {
					resolve();
					try {
						await navigation.complete;
					} catch {
						// A second navigation can intentionally replace an in-flight transition.
					}
				});
				void transition.finished.catch(() => {});
			} catch {
				resolve();
			}
		});
	});
</script>

<svelte:head>
	<link rel="icon" type="image/png" href={icon} />
	<link rel="apple-touch-icon" href={icon} />
	<meta name="application-name" content="Cadence" />
	<meta name="theme-color" content="#08080a" />
</svelte:head>
{@render children()}
