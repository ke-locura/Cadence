<script lang="ts">
	import { onNavigate } from '$app/navigation';
	import './layout.css';
	import faviconUrl from '$lib/logo.png';
	// Geist carries the whole wordmark, so the variable axes are loaded up front
	// rather than swapped in after first paint.
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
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
	<!-- The tab carries the same logo asset the lockup does, so the browser chrome
	     and the product agree on what Cadence looks like. -->
	<link rel="icon" href={faviconUrl} />
	<link rel="apple-touch-icon" href={faviconUrl} />
	<meta name="application-name" content="Cadence" />
	<meta name="theme-color" content="#09070f" />
</svelte:head>
{@render children()}
