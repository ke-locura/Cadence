<script lang="ts">
	import { onNavigate } from '$app/navigation';
	import './layout.css';
	// Geist is the whole brand now that the mark is type only, so the variable
	// axes are loaded up front rather than swapped in after first paint.
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '$lib/styles/globals.css';
	import '$lib/styles/typography.css';
	import '$lib/styles/theme.css';
	import '$lib/styles/tokens.css';
	import '$lib/styles/motion.css';
	import '$lib/styles/screenplay.css';

	let { children } = $props();

	/** The wordmark's initial, drawn as type so the tab matches the product. */
	const FAVICON =
		'data:image/svg+xml,' +
		encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
				`<rect width="64" height="64" rx="14" fill="#100e17"/>` +
				`<text x="32" y="45" text-anchor="middle" font-family="Geist, ui-sans-serif, system-ui, sans-serif" ` +
				`font-size="42" font-weight="620" letter-spacing="-2" fill="#c8b2ff">C</text></svg>`
		);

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
	<!-- The mark is typographic, so the favicon is the wordmark's C set in the
	     same face rather than a raster icon that would contradict it. -->
	<link rel="icon" href={FAVICON} />
	<meta name="application-name" content="Cadence" />
	<meta name="theme-color" content="#0a0910" />
</svelte:head>
{@render children()}
