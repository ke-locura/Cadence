<script lang="ts">
	import { onMount } from 'svelte';
	import ScreenplayEditor from './ScreenplayEditor.svelte';
	import { screenplayLayoutCssText } from '$lib/screenplay';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';

	interface Props {
		session: EditorSession;
		zoom: number;
		workspace?: WorkspaceState;
	}

	let { session, zoom, workspace }: Props = $props();
	const layoutStyle = screenplayLayoutCssText();
	let canvas = $state<HTMLDivElement>();
	let scrollRestored = false;

	function onScroll(): void {
		if (!scrollRestored || !workspace || !canvas) return;
		workspace.setBoundScrollTop(canvas.scrollTop);
	}

	onMount(() => {
		let secondFrame = 0;
		const firstFrame = requestAnimationFrame(() => {
			secondFrame = requestAnimationFrame(() => {
				if (canvas) canvas.scrollTop = workspace?.boundScrollTop ?? 0;
				scrollRestored = true;
			});
		});
		return () => {
			cancelAnimationFrame(firstFrame);
			cancelAnimationFrame(secondFrame);
		};
	});
</script>

<div
	bind:this={canvas}
	class="screenplay-canvas"
	data-testid="screenplay-canvas"
	data-editor-scroll
	onscroll={onScroll}
>
	<div class="screenplay-scaler" style="transform: scale({zoom});">
		<div style={layoutStyle}>
			<ScreenplayEditor
				{session}
				restoreElementId={workspace?.activeElementId}
				restoreOffset={workspace?.cursorOffset ?? 0}
				typewriter={workspace?.typewriter ?? false}
			/>
		</div>
	</div>
</div>
