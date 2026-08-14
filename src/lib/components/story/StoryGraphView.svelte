<script lang="ts">
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import Crosshair from '@lucide/svelte/icons/crosshair';
	import ObjectInspector from './ObjectInspector.svelte';
	import EntityPicker from './EntityPicker.svelte';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import { sameRef, STORY_ENTITY_LABELS, type StoryRef } from '$lib/story/types';

	/**
	 * The story graph, drawn.
	 *
	 * An exploration tool, deliberately not the writing surface. It answers "what
	 * is this connected to" in one look, which a list of links cannot, and it is
	 * two clicks away from the page rather than in front of it.
	 *
	 * The layout is radial around one focus rather than a force simulation. A
	 * force layout looks impressive and moves things every time you glance at it;
	 * a writer needs the same object to be in the same place twice. Rings are
	 * stable, deterministic, and cheap enough to redraw on every selection.
	 */

	interface Props {
		story: StoryState;
		ongoto: (sceneId: string) => void;
		onfindreferences: (ref: StoryRef) => void;
	}

	let { story, ongoto, onfindreferences }: Props = $props();

	const graph = $derived(story.graph);

	/** Sensible opening focus: the most-spoken character, else the first scene. */
	const fallbackFocus = $derived.by((): StoryRef | null => {
		const lead = [...graph.characters].sort((a, b) => b.dialogueCount - a.dialogueCount)[0];
		if (lead) return { kind: 'character', id: lead.name };
		const scene = graph.scenes[0];
		return scene ? { kind: 'scene', id: scene.id } : null;
	});

	let chosen = $state<StoryRef | null>(null);
	const focus = $derived(chosen ?? story.selection ?? fallbackFocus);

	let zoom = $state(1);
	let panX = $state(0);
	let panY = $state(0);
	let dragging = $state(false);
	let dragOrigin = { x: 0, y: 0, panX: 0, panY: 0 };

	const WIDTH = 900;
	const HEIGHT = 560;
	const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 };

	interface Placed {
		ref: StoryRef;
		title: string;
		subtitle: string;
		x: number;
		y: number;
		ring: number;
	}

	/**
	 * Two rings out from the focus, capped.
	 *
	 * A hundred-scene screenplay with a lead in eighty of them would otherwise
	 * draw eighty labels on top of each other and say nothing. The cap keeps the
	 * picture readable; the inspector beside it holds the complete list.
	 */
	const layout = $derived.by(() => {
		if (!focus) return { nodes: [] as Placed[], edges: [] as Array<{ from: Placed; to: Placed }> };

		const focusNode = graph.resolve(focus);
		if (!focusNode)
			return { nodes: [] as Placed[], edges: [] as Array<{ from: Placed; to: Placed }> };

		const center: Placed = {
			ref: focus,
			title: focusNode.title,
			subtitle: focusNode.subtitle,
			x: CENTER.x,
			y: CENTER.y,
			ring: 0
		};

		const first = graph.references(focus).slice(0, 12);
		const inner: Placed[] = first.map((node, index) => {
			const angle = (index / Math.max(1, first.length)) * Math.PI * 2 - Math.PI / 2;
			return {
				ref: node.ref,
				title: node.title,
				subtitle: node.subtitle,
				x: CENTER.x + Math.cos(angle) * 175,
				y: CENTER.y + Math.sin(angle) * 135,
				ring: 1
			};
		});

		// A plain record rather than a Map: this is a local lookup built and thrown
		// away inside one derivation, and nothing reactive ever reads it.
		const placed: Record<string, Placed> = { [`${focus.kind}:${focus.id}`]: center };
		for (const node of inner) placed[`${node.ref.kind}:${node.ref.id}`] = node;

		const outer: Placed[] = [];
		const edges: Array<{ from: Placed; to: Placed }> = inner.map((node) => ({
			from: center,
			to: node
		}));

		for (const [index, node] of inner.entries()) {
			const neighbours = graph.references(node.ref).slice(0, 3);
			let slot = 0;
			for (const neighbour of neighbours) {
				const key = `${neighbour.ref.kind}:${neighbour.ref.id}`;
				const existing = placed[key];
				if (existing) {
					if (existing !== center && existing !== node) edges.push({ from: node, to: existing });
					continue;
				}
				if (outer.length >= 24) break;
				const baseAngle = (index / Math.max(1, inner.length)) * Math.PI * 2 - Math.PI / 2;
				// Siblings are pushed apart by angle *and* staggered in distance. Angle
				// alone is not enough: a node label is 144px wide, and three siblings
				// off one parent would sit closer than that and overlap into a blur.
				const spread = (slot - 1) * 0.34;
				const reach = slot % 2 === 0 ? 1 : 1.24;
				// Radii are chosen so the furthest node, label box included, still
				// lands inside the viewBox. A node drawn half off the canvas reads as
				// a rendering fault rather than as a graph that needs panning.
				const placement: Placed = {
					ref: neighbour.ref,
					title: neighbour.title,
					subtitle: neighbour.subtitle,
					x: CENTER.x + Math.cos(baseAngle + spread) * 288 * reach,
					y: CENTER.y + Math.sin(baseAngle + spread) * 196 * reach,
					ring: 2
				};
				placed[key] = placement;
				outer.push(placement);
				edges.push({ from: node, to: placement });
				slot += 1;
			}
		}

		return { nodes: [center, ...inner, ...outer], edges };
	});

	const kindColor: Record<string, string> = {
		scene: 'var(--color-indigo-soft)',
		character: 'var(--color-accent)',
		location: 'var(--color-accent-muted)',
		prop: 'var(--color-success)',
		beat: 'var(--color-warning)',
		thread: 'var(--color-indigo)',
		lore: 'var(--color-text-muted)',
		note: 'var(--color-text-muted)',
		highlight: 'var(--color-text-muted)',
		bookmark: 'var(--color-text-muted)'
	};

	function selectNode(ref: StoryRef): void {
		chosen = ref;
		story.select(ref);
	}

	function onWheel(event: WheelEvent): void {
		event.preventDefault();
		zoom = Math.min(2.2, Math.max(0.5, zoom - event.deltaY * 0.0015));
	}

	function onPointerDown(event: PointerEvent): void {
		dragging = true;
		dragOrigin = { x: event.clientX, y: event.clientY, panX, panY };
		(event.currentTarget as SVGElement).setPointerCapture(event.pointerId);
	}

	function onPointerMove(event: PointerEvent): void {
		if (!dragging) return;
		panX = dragOrigin.panX + (event.clientX - dragOrigin.x);
		panY = dragOrigin.panY + (event.clientY - dragOrigin.y);
	}

	function onPointerUp(event: PointerEvent): void {
		dragging = false;
		const element = event.currentTarget as SVGElement;
		if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
	}

	function reset(): void {
		zoom = 1;
		panX = 0;
		panY = 0;
	}

	function truncate(value: string, max = 22): string {
		return value.length > max ? `${value.slice(0, max - 1)}…` : value;
	}
</script>

<div class="graph">
	<header class="graph__bar">
		<div class="graph__focus">
			<EntityPicker
				{graph}
				label="Focus"
				value={focus}
				onchange={(ref) => {
					chosen = ref;
					if (ref) story.select(ref);
				}}
				placeholder="Choose something to explore"
			/>
		</div>
		<div class="graph__zoom">
			<button
				type="button"
				aria-label="Zoom out"
				onclick={() => (zoom = Math.max(0.5, zoom - 0.15))}
			>
				<ZoomOut size={15} aria-hidden="true" />
			</button>
			<span class="graph__level">{Math.round(zoom * 100)}%</span>
			<button
				type="button"
				aria-label="Zoom in"
				onclick={() => (zoom = Math.min(2.2, zoom + 0.15))}
			>
				<ZoomIn size={15} aria-hidden="true" />
			</button>
			<button type="button" aria-label="Reset view" onclick={reset}>
				<Crosshair size={15} aria-hidden="true" />
			</button>
		</div>
	</header>

	<div class="graph__body">
		<div class="canvas">
			{#if layout.nodes.length === 0}
				<p class="canvas__empty">
					Write a scene, or create a beat, and the graph will have something to connect.
				</p>
			{:else}
				<!--
					`group`, not `img`: the nodes inside are real buttons a keyboard user
					can reach, and an image cannot contain interactive children. The
					accessible name lives on the group so screen readers still announce
					what this is before walking into it.
				-->
				<svg
					viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
					role="group"
					aria-label="Story graph"
					class:is-dragging={dragging}
					onwheel={onWheel}
					onpointerdown={onPointerDown}
					onpointermove={onPointerMove}
					onpointerup={onPointerUp}
					onpointercancel={onPointerUp}
				>
					<g
						transform={`translate(${panX} ${panY}) scale(${zoom}) translate(${(1 - 1 / zoom) * 0} 0)`}
					>
						{#each layout.edges as edge, index (index)}
							<line
								x1={edge.from.x}
								y1={edge.from.y}
								x2={edge.to.x}
								y2={edge.to.y}
								class="edge"
								class:is-outer={edge.to.ring === 2}
							/>
						{/each}

						{#each layout.nodes as node (`${node.ref.kind}:${node.ref.id}`)}
							{@const isFocus = focus !== null && sameRef(node.ref, focus)}
							<g
								class="node"
								class:is-focus={isFocus}
								transform={`translate(${node.x} ${node.y})`}
								role="button"
								tabindex="0"
								aria-label={`${STORY_ENTITY_LABELS[node.ref.kind]}: ${node.title}`}
								onclick={() => selectNode(node.ref)}
								onkeydown={(event) => {
									if (event.key === 'Enter' || event.key === ' ') {
										event.preventDefault();
										selectNode(node.ref);
									}
								}}
							>
								<rect
									x={-72}
									y={-17}
									width={144}
									height={34}
									rx={8}
									class="node__box"
									style={`--node-color:${kindColor[node.ref.kind] ?? 'var(--color-text-muted)'}`}
								/>
								<circle cx={-60} cy={0} r={3.5} style={`fill:${kindColor[node.ref.kind]}`} />
								<text x={-50} y={-2} class="node__title">{truncate(node.title)}</text>
								<text x={-50} y={9} class="node__sub">
									{truncate(STORY_ENTITY_LABELS[node.ref.kind], 18)}
								</text>
							</g>
						{/each}
					</g>
				</svg>
				{#if layout.nodes.length === 1}
					<!-- One node is a true answer, not a broken view: this object is not
					     connected to anything yet. Saying so beats an empty canvas. -->
					<p class="canvas__lonely">
						Nothing is connected to this yet. Write a character into the scene, attach a beat, or
						create a dependency, and the connections appear here.
					</p>
				{/if}
				<p class="canvas__hint">Drag to pan · scroll to zoom · click a node to explore it</p>
			{/if}
		</div>

		<aside class="graph__inspector">
			{#if focus}
				<ObjectInspector
					{graph}
					target={focus}
					compact
					onopen={selectNode}
					{ongoto}
					{onfindreferences}
				/>
			{/if}
		</aside>
	</div>
</div>

<style>
	.graph {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	.graph__bar {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
		padding: var(--space-4) var(--space-5);
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.graph__focus {
		min-width: 260px;
		max-width: 420px;
		flex: 1;
	}

	.graph__zoom {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	.graph__zoom button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
		color: var(--color-text-secondary);
	}

	.graph__zoom button:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.graph__level {
		min-width: 44px;
		text-align: center;
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.graph__body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		flex: 1;
		min-height: 0;
	}

	.canvas {
		position: relative;
		min-height: 340px;
		background:
			radial-gradient(
				60% 60% at 50% 45%,
				color-mix(in srgb, var(--color-indigo-core) 16%, transparent),
				transparent 70%
			),
			var(--color-background);
	}

	.canvas__empty {
		padding: var(--space-8);
		font-size: 0.8125rem;
		color: var(--color-text-muted);
	}

	svg {
		width: 100%;
		height: 100%;
		cursor: grab;
		touch-action: none;
	}

	svg.is-dragging {
		cursor: grabbing;
	}

	.edge {
		stroke: color-mix(in srgb, var(--color-accent) 34%, transparent);
		stroke-width: 1.2;
	}

	.edge.is-outer {
		stroke: color-mix(in srgb, var(--color-text-muted) 34%, transparent);
		stroke-dasharray: 3 3;
	}

	.node {
		cursor: pointer;
	}

	.node__box {
		fill: var(--color-surface-2);
		stroke: color-mix(in srgb, var(--node-color) 45%, transparent);
		stroke-width: 1;
	}

	.node:hover .node__box {
		stroke: var(--node-color);
		fill: var(--color-surface-3);
	}

	.node.is-focus .node__box {
		stroke: var(--color-accent-bright);
		stroke-width: 1.6;
		fill: var(--color-surface-3);
	}

	.node__title {
		font-size: 10px;
		font-family: var(--font-mono);
		fill: var(--color-text-primary);
	}

	.node__sub {
		font-size: 8px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		fill: var(--color-text-muted);
	}

	.canvas__hint {
		position: absolute;
		left: var(--space-4);
		bottom: var(--space-3);
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.canvas__lonely {
		position: absolute;
		left: 50%;
		top: 62%;
		transform: translateX(-50%);
		max-width: 44ch;
		text-align: center;
		font-size: 0.75rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.graph__inspector {
		border-top: 1px solid var(--color-border-subtle);
		overflow-y: auto;
		background: var(--color-surface-1);
	}

	@media (min-width: 1100px) {
		.graph__body {
			grid-template-columns: minmax(0, 1fr) 300px;
		}

		.graph__inspector {
			border-top: 0;
			border-left: 1px solid var(--color-border-subtle);
		}
	}
</style>
