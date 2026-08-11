<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Fully recovered: markup, props, copy, both button variants and the
	data-dialog-initial-focus hint are verbatim from the SSR region. Its handlers
	survived compilation because they are props rather than inline listeners. The
	style block is recovered from stage-theme.DYWbRiP1.css by its svelte-jx1i6w
	scope hash.
-->
<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import { STAGE_DESCRIPTIONS, STAGE_LABELS, type ProductionStage } from '$lib/craft/stages';

	interface Props {
		stage: ProductionStage;
		onconfirm: (stage: ProductionStage) => void;
		ondecline: () => void;
	}

	let { stage, onconfirm, ondecline }: Props = $props();
</script>

<Dialog
	title={`Advance to ${STAGE_LABELS[stage]}?`}
	description="Your project appears ready for this stage. Would you like to advance?"
	onclose={ondecline}
>
	<p class="stage-confirm__meaning">{STAGE_DESCRIPTIONS[stage]}</p>

	{#snippet footer()}
		<Button variant="ghost" onclick={ondecline}>Not yet</Button>
		<Button variant="primary" onclick={() => onconfirm(stage)} data-dialog-initial-focus>
			Advance
		</Button>
	{/snippet}
</Dialog>

<style>
	.stage-confirm__meaning {
		font-size: var(--text-base);
		color: var(--color-text-secondary);
	}
</style>
