<script lang="ts">
	import SuggestionMenu from './SuggestionMenu.svelte';
	import type { SuggestionItem } from '$lib/screenplay';

	interface Props {
		items: SuggestionItem[];
		activeIndex: number;
		x: number;
		y: number;
		above: boolean;
		maxHeight: number;
		onselect: (item: SuggestionItem) => void;
		onhover: (index: number) => void;
	}

	let props: Props = $props();
</script>

<SuggestionMenu title="Transitions" {...props} />
