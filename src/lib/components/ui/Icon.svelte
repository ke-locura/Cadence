<script lang="ts">
	export type IconName =
		| 'projects'
		| 'recent'
		| 'archived'
		| 'settings'
		| 'help'
		| 'search'
		| 'plus'
		| 'bell'
		| 'menu'
		| 'more'
		| 'close'
		| 'film'
		| 'arrow-left';

	interface Props {
		name: IconName;
		size?: number;
	}

	let { name, size = 18 }: Props = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.6"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if name === 'projects'}
		<path
			d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 18.5H4.5A1.5 1.5 0 0 1 3 17z"
		/>
	{:else if name === 'recent'}
		<circle cx="12" cy="12" r="8" />
		<path d="M12 8v4.5l3 1.8" />
	{:else if name === 'archived'}
		<path d="M4 7h16v3H4z" />
		<path d="M5 10v8h14v-8" />
		<path d="M10 13.5h4" />
	{:else if name === 'settings'}
		<circle cx="12" cy="12" r="3" />
		<path
			d="M12 3v2.2M12 18.8V21M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M3 12h2.2M18.8 12H21M5.2 18.8l1.6-1.6M17.2 6.8l1.6-1.6"
		/>
	{:else if name === 'help'}
		<circle cx="12" cy="12" r="8" />
		<path d="M9.6 9.4a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1 .8-1 1.6" />
		<path d="M12 16.2h.01" />
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="6" />
		<path d="m20 20-3.2-3.2" />
	{:else if name === 'plus'}
		<path d="M12 5v14M5 12h14" />
	{:else if name === 'bell'}
		<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" />
		<path d="M10.5 19a1.8 1.8 0 0 0 3 0" />
	{:else if name === 'menu'}
		<path d="M4 7h16M4 12h16M4 17h16" />
	{:else if name === 'more'}
		<circle cx="5.5" cy="12" r="1" />
		<circle cx="12" cy="12" r="1" />
		<circle cx="18.5" cy="12" r="1" />
	{:else if name === 'close'}
		<path d="M6 6l12 12M18 6 6 18" />
	{:else if name === 'film'}
		<rect x="4" y="5" width="16" height="14" rx="1.5" />
		<path d="M8 5v14M16 5v14M4 9.5h4M16 9.5h4M4 14.5h4M16 14.5h4" />
	{:else if name === 'arrow-left'}
		<path d="M19 12H5" />
		<path d="m11 6-6 6 6 6" />
	{/if}
</svg>
