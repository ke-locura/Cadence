<script lang="ts">
	import icon from '$lib/assets/icon.png';

	type LogoSize = 'compact' | 'standard';

	interface Props {
		size?: LogoSize;
		alt?: string;
		decorative?: boolean;
	}

	let { size = 'standard', alt = 'Cadence', decorative = false }: Props = $props();
	let failed = $state(false);

	const accessibleLabel = $derived(decorative ? '' : alt.trim() || 'Cadence');
</script>

<span
	class="cadence-logo"
	class:cadence-logo--compact={size === 'compact'}
	class:cadence-logo--failed={failed}
>
	{#if !failed}
		<img
			src={icon}
			alt={accessibleLabel}
			aria-hidden={decorative ? 'true' : undefined}
			width="512"
			height="512"
			draggable="false"
			onerror={() => (failed = true)}
		/>
	{:else if !decorative}
		<span class="cadence-logo__fallback" role="img" aria-label={accessibleLabel}>Cadence</span>
	{/if}
</span>

<style>
	.cadence-logo {
		display: inline-flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 64px;
		aspect-ratio: 1;
		overflow: hidden;
	}

	.cadence-logo--compact {
		width: 24px;
		height: 24px;
	}

	.cadence-logo img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.cadence-logo__fallback {
		font-size: 0.6875rem;
		font-weight: 600;
		line-height: 1;
		color: var(--color-text-secondary);
	}
</style>
