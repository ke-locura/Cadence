<script lang="ts">
	import { snapshotsRepo } from '$lib/db';
	import { formatRuntime, type ScriptDocument } from '$lib/screenplay';
	import { comparePacing, formatSceneSeconds, formatTimecode } from '$lib/story/pacing';
	import type { StoryState } from '$lib/stores/story-store.svelte';
	import type { Snapshot } from '$lib/db/cadence-db';
	import { deriveActs } from '$lib/story/query';
	import { logInternalError } from '$lib/util/logging';

	/**
	 * Pacing telemetry.
	 *
	 * The screenplay as a film timeline: every scene given the width of the time
	 * it plays for, so a two-minute scene is visibly twice the two-line scene
	 * beside it. Scrubbing across it moves the screenplay, which is the whole
	 * point - this is a way of navigating the script by its shape.
	 *
	 * Nothing here calls a scene good or bad. Colour encodes speech density in
	 * words per minute and the number is printed next to every reading, so the
	 * visualisation can always be checked against the figure it came from.
	 */

	interface Props {
		story: StoryState;
		document: ScriptDocument;
		/** Go to the scene and leave the deck. For "open this scene". */
		ongoto: (sceneId: string) => void;
		/**
		 * Move the screenplay behind the deck without leaving it.
		 *
		 * Scrubbing is a continuous gesture: navigating away on the first pointer
		 * move would end the drag the moment it started, which is exactly what a
		 * timeline must not do.
		 */
		onscrub: (sceneId: string) => void;
	}

	let { story, document: currentDocument, ongoto, onscrub }: Props = $props();

	const profile = $derived(story.pacing);
	const acts = $derived(deriveActs(story.graph));

	let scope = $state<string>('all');
	let selectedId = $state<string | null>(null);
	let scrubbing = $state(false);
	let track = $state<HTMLDivElement>();

	const scenes = $derived.by(() => {
		if (scope === 'all') return profile.scenes;
		const act = acts.find((entry) => entry.label === scope);
		if (!act) return profile.scenes;
		return profile.scenes.filter((scene) => act.sceneIds.includes(scene.sceneId));
	});

	const scopeSeconds = $derived(scenes.reduce((sum, scene) => sum + scene.seconds, 0));
	const selected = $derived(
		scenes.find((scene) => scene.sceneId === selectedId) ?? scenes[0] ?? null
	);

	/** Density bounds for the colour ramp, taken from this script rather than fixed. */
	const densityRange = $derived.by(() => {
		const values = scenes.map((scene) => scene.wordsPerMinute).filter((value) => value > 0);
		if (values.length === 0) return { low: 0, high: 1 };
		return { low: Math.min(...values), high: Math.max(...values) };
	});

	function densityRatio(wordsPerMinute: number): number {
		const { low, high } = densityRange;
		if (high <= low) return 0.5;
		return Math.min(1, Math.max(0, (wordsPerMinute - low) / (high - low)));
	}

	/** One hue, one ramp: intensity means speech density and nothing else. */
	function densityFill(wordsPerMinute: number): string {
		return `color-mix(in srgb, var(--color-indigo-soft) ${18 + Math.round(densityRatio(wordsPerMinute) * 62)}%, var(--color-surface-2))`;
	}

	/**
	 * A column is as wide as the time it plays for and as tall as it runs against
	 * the longest scene. Two encodings, both of duration, which is what makes the
	 * strip read as a film timeline rather than a bar chart: the eye gets the
	 * rhythm from the widths and the outliers from the heights.
	 */
	function columnStyle(seconds: number): string {
		const share = scopeSeconds === 0 ? 0 : seconds / scopeSeconds;
		return `flex-grow:${Math.max(0.4, share * 1000)}`;
	}

	function barStyle(seconds: number, wordsPerMinute: number): string {
		const longest = Math.max(1, ...scenes.map((scene) => scene.seconds));
		const height = Math.max(8, Math.round((seconds / longest) * 100));
		return `height:${height}%;background:${densityFill(wordsPerMinute)}`;
	}

	/** Which scene sits under a point on the track, by elapsed time. */
	function sceneAtRatio(ratio: number): string | null {
		if (scenes.length === 0) return null;
		const targetSeconds = ratio * scopeSeconds;
		let elapsed = 0;
		for (const scene of scenes) {
			elapsed += scene.seconds;
			if (elapsed >= targetSeconds) return scene.sceneId;
		}
		return scenes.at(-1)?.sceneId ?? null;
	}

	function scrubTo(clientX: number, navigate: boolean): void {
		if (!track) return;
		const bounds = track.getBoundingClientRect();
		const ratio = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
		const sceneId = sceneAtRatio(ratio);
		if (!sceneId || sceneId === selectedId) return;
		selectedId = sceneId;
		if (navigate) onscrub(sceneId);
	}

	function onPointerDown(event: PointerEvent): void {
		scrubbing = true;
		track?.setPointerCapture(event.pointerId);
		scrubTo(event.clientX, true);
	}

	function onPointerMove(event: PointerEvent): void {
		if (!scrubbing) return;
		scrubTo(event.clientX, true);
	}

	function onPointerUp(event: PointerEvent): void {
		if (!scrubbing) return;
		scrubbing = false;
		if (track?.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
	}

	/**
	 * Selecting a scene from the timeline or the heatmap moves the page behind
	 * the deck but keeps the writer here. Browsing the shape of a script means
	 * looking at several scenes in a row; being thrown back to the page on the
	 * first click would make that impossible.
	 */
	function pick(sceneId: string): void {
		selectedId = sceneId;
		onscrub(sceneId);
	}

	/* ---- draft comparison */

	let snapshots = $state<Snapshot[]>([]);
	let comparisonId = $state<string>('');
	let comparisonLoaded = $state(false);

	async function loadSnapshots(): Promise<void> {
		try {
			snapshots = await snapshotsRepo.listSnapshots(currentDocument.id);
		} catch (error) {
			logInternalError('story-load', error);
		} finally {
			comparisonLoaded = true;
		}
	}

	const comparisonSnapshot = $derived(
		snapshots.find((snapshot) => snapshot.id === comparisonId) ?? null
	);

	const comparison = $derived(
		comparisonSnapshot ? comparePacing(comparisonSnapshot.document, currentDocument) : null
	);

	$effect(() => {
		if (!comparisonLoaded) void loadSnapshots();
	});
</script>

<div class="pacing">
	{#if profile.scenes.length === 0}
		<p class="pacing__empty">
			Add a scene heading and the timeline will show how the screenplay plays.
		</p>
	{:else}
		<header class="summary">
			<div class="summary__stat">
				<span class="summary__value">{formatRuntime(Math.round(profile.totalSeconds / 60))}</span>
				<span class="summary__label">Total runtime</span>
			</div>
			<div class="summary__stat">
				<span class="summary__value">{profile.scenes.length}</span>
				<span class="summary__label">Scenes</span>
			</div>
			<div class="summary__stat">
				<span class="summary__value">{formatSceneSeconds(profile.meanSceneSeconds)}</span>
				<span class="summary__label">Average scene</span>
			</div>
			<div class="summary__stat">
				<span class="summary__value">{formatSceneSeconds(profile.medianSceneSeconds)}</span>
				<span class="summary__label">Median scene</span>
			</div>
			<div class="summary__stat">
				<span class="summary__value">{Math.round(profile.dialogueShare * 100)}%</span>
				<span class="summary__label">Dialogue</span>
			</div>
			<div class="summary__stat">
				<span class="summary__value">{Math.round(profile.actionShare * 100)}%</span>
				<span class="summary__label">Action</span>
			</div>
		</header>

		<section class="scopes" aria-label="Pacing scope">
			<button
				type="button"
				class="scope"
				class:is-active={scope === 'all'}
				onclick={() => (scope = 'all')}
			>
				Whole script
			</button>
			{#each acts as act (act.label)}
				<button
					type="button"
					class="scope"
					class:is-active={scope === act.label}
					onclick={() => (scope = act.label)}
				>
					{act.label}
				</button>
			{/each}
		</section>

		<section class="timeline" aria-label="Runtime timeline">
			<div class="timeline__scale">
				<span>{formatTimecode(0)}</span>
				<span>{formatTimecode(scopeSeconds / 2)}</span>
				<span>{formatTimecode(scopeSeconds)}</span>
			</div>

			<!-- Drag anywhere on the track to scrub. Each scene is also a button, so
			     the same navigation is reachable by keyboard. -->
			<div
				bind:this={track}
				class="track"
				class:is-scrubbing={scrubbing}
				role="group"
				aria-label="Scrub the screenplay by runtime"
				onpointerdown={onPointerDown}
				onpointermove={onPointerMove}
				onpointerup={onPointerUp}
				onpointercancel={onPointerUp}
			>
				{#each scenes as scene (scene.sceneId)}
					<button
						type="button"
						class="column"
						class:is-selected={selected?.sceneId === scene.sceneId}
						style={columnStyle(scene.seconds)}
						title={`Scene ${scene.number} · ${scene.heading} · ${formatSceneSeconds(scene.seconds)} · ${scene.wordsPerMinute} w/min`}
						aria-label={`Scene ${scene.number}, ${scene.heading}, ${formatSceneSeconds(scene.seconds)}`}
						onclick={() => pick(scene.sceneId)}
					>
						<span class="column__bar" style={barStyle(scene.seconds, scene.wordsPerMinute)}></span>
					</button>
				{/each}
			</div>

			{#if selected}
				<p class="timeline__reading">
					<span class="timeline__marker">↑</span>
					Scene {selected.number} · {selected.heading} · at {formatTimecode(
						selected.elapsedSeconds - selected.seconds
					)}
				</p>
			{/if}
		</section>

		<div class="split">
			<section class="heatmap" aria-label="Pacing heatmap">
				<h3>Scene by scene</h3>
				<ul class="heat">
					{#each scenes as scene (scene.sceneId)}
						<li>
							<!--
								Intensity lives in the bar, never behind the readings. Colour
								under the text would make the numbers hardest to read exactly
								where density is highest, which is the opposite of the point.
							-->
							<button
								type="button"
								class="heat__cell"
								class:is-selected={selected?.sceneId === scene.sceneId}
								onclick={() => pick(scene.sceneId)}
							>
								<span class="heat__number">{scene.number}</span>
								<span class="heat__time">{formatSceneSeconds(scene.seconds)}</span>
								<span class="heat__wpm">{scene.wordsPerMinute} w/min</span>
								<span
									class="heat__bar"
									style={`background:${densityFill(scene.wordsPerMinute)}`}
									aria-hidden="true"
								></span>
							</button>
						</li>
					{/each}
				</ul>
				<p class="legend">
					Colour shows speech density from {densityRange.low} to {densityRange.high} words per minute
					across this scope. Density is a description of how a scene reads, not a verdict on it.
				</p>
			</section>

			<aside class="detail">
				{#if selected}
					<h3>Scene {selected.number}</h3>
					<p class="detail__heading">{selected.heading}</p>
					<dl class="detail__facts">
						<div>
							<dt>Runtime</dt>
							<dd>{formatSceneSeconds(selected.seconds)}</dd>
						</div>
						<div>
							<dt>Pages</dt>
							<dd>{selected.pages}</dd>
						</div>
						<div>
							<dt>Words</dt>
							<dd>{selected.words}</dd>
						</div>
						<div>
							<dt>Words / min</dt>
							<dd>{selected.wordsPerMinute}</dd>
						</div>
						<div>
							<dt>Dialogue</dt>
							<dd>{Math.round(selected.dialogueShare * 100)}%</dd>
						</div>
						<div>
							<dt>Action</dt>
							<dd>{Math.round(selected.actionShare * 100)}%</dd>
						</div>
						<div>
							<dt>Vs. average</dt>
							<dd>{selected.relativeToMean.toFixed(2)}×</dd>
						</div>
						<div>
							<dt>Starts at</dt>
							<dd>{formatTimecode(selected.elapsedSeconds - selected.seconds)}</dd>
						</div>
					</dl>

					<div class="bars">
						<div class="bars__row">
							<span>Dialogue</span>
							<span
								class="bars__fill bars__fill--dialogue"
								style={`width:${selected.seconds === 0 ? 0 : (selected.dialogueSeconds / selected.seconds) * 100}%`}
							></span>
							<span class="bars__value">{formatSceneSeconds(selected.dialogueSeconds)}</span>
						</div>
						<div class="bars__row">
							<span>Action</span>
							<span
								class="bars__fill bars__fill--action"
								style={`width:${selected.seconds === 0 ? 0 : (selected.actionSeconds / selected.seconds) * 100}%`}
							></span>
							<span class="bars__value">{formatSceneSeconds(selected.actionSeconds)}</span>
						</div>
						<div class="bars__row">
							<span>Structure</span>
							<span
								class="bars__fill bars__fill--structure"
								style={`width:${selected.seconds === 0 ? 0 : (selected.structureSeconds / selected.seconds) * 100}%`}
							></span>
							<span class="bars__value">{formatSceneSeconds(selected.structureSeconds)}</span>
						</div>
					</div>

					{#if selected.labels.length > 0}
						<ul class="detail__labels">
							{#each selected.labels as label (label)}
								<li>{label}</li>
							{/each}
						</ul>
					{/if}

					{#if selected.characters.length > 0}
						<p class="detail__cast">{selected.characters.join(' · ')}</p>
					{/if}

					<button type="button" class="detail__go" onclick={() => ongoto(selected.sceneId)}>
						Open this scene
					</button>
				{/if}
			</aside>
		</div>

		<section class="compare" aria-label="Compare drafts">
			<div class="compare__head">
				<h3>Compare with an earlier draft</h3>
				<select
					aria-label="Draft to compare with"
					bind:value={comparisonId}
					disabled={snapshots.length === 0}
				>
					<option value="">
						{snapshots.length === 0 ? 'No saved drafts yet' : 'Choose a saved draft'}
					</option>
					{#each snapshots as snapshot (snapshot.id)}
						<option value={snapshot.id}>
							{snapshot.label ?? `Revision ${snapshot.revision}`} ·
							{new Date(snapshot.createdAt).toLocaleDateString()}
						</option>
					{/each}
				</select>
			</div>

			{#if comparison}
				<div class="compare__totals">
					<span>
						Runtime {formatRuntime(Math.round(comparison.previousTotalSeconds / 60))} →
						{formatRuntime(Math.round(comparison.currentTotalSeconds / 60))}
					</span>
					<span>
						Scenes {comparison.previousSceneCount} → {comparison.currentSceneCount}
					</span>
				</div>
				<ul class="compare__rows">
					{#each comparison.rows.filter((row) => row.deltaSeconds !== 0) as row (row.sceneId)}
						<li class="compare__row">
							<span class="compare__scene">
								{row.number === null ? 'Cut' : `Scene ${row.number}`} · {row.heading}
							</span>
							<span
								class="compare__delta"
								class:is-up={row.deltaSeconds > 0}
								class:is-down={row.deltaSeconds < 0}
							>
								{row.deltaSeconds > 0 ? '+' : ''}{row.deltaSeconds}s
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<style>
	.pacing {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-5);
	}

	.pacing__empty {
		font-size: 0.875rem;
		color: var(--color-text-muted);
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
	}

	.summary__stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.summary__value {
		font-size: 1.25rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.summary__label {
		font-size: 0.625rem;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.scopes {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.scope {
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-full);
		background: var(--color-surface-1);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.scope.is-active {
		border-color: var(--color-accent);
		color: var(--color-accent-bright);
	}

	.timeline {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.timeline__scale {
		display: flex;
		justify-content: space-between;
		font-family: var(--font-mono);
		font-size: 0.625rem;
		color: var(--color-text-muted);
	}

	.track {
		display: flex;
		align-items: flex-end;
		gap: 1px;
		height: 132px;
		padding: var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		cursor: ew-resize;
		touch-action: none;
	}

	.track.is-scrubbing {
		border-color: var(--color-accent);
	}

	.column {
		display: flex;
		align-items: flex-end;
		flex-basis: 0;
		min-width: 3px;
		height: 100%;
		padding: 0;
		border: 0;
		border-radius: 2px;
		background: color-mix(in srgb, var(--color-surface-2) 45%, transparent);
	}

	.column__bar {
		display: block;
		width: 100%;
		border-radius: 2px;
	}

	.column:hover,
	.column.is-selected {
		outline: 1px solid var(--color-accent);
		outline-offset: 1px;
	}

	.timeline__reading {
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.timeline__marker {
		color: var(--color-accent);
	}

	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
	}

	.heatmap h3,
	.detail h3,
	.compare h3 {
		margin-bottom: var(--space-3);
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.heat {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
		gap: var(--space-1);
	}

	.heat__cell {
		display: flex;
		flex-direction: column;
		gap: 1px;
		width: 100%;
		padding: var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
		text-align: left;
	}

	.heat__bar {
		display: block;
		height: 5px;
		margin-top: var(--space-1);
		border-radius: 3px;
	}

	.heat__cell:hover,
	.heat__cell.is-selected {
		border-color: var(--color-accent);
	}

	.heat__number {
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.heat__time {
		font-size: 0.625rem;
		color: var(--color-text-secondary);
	}

	.heat__wpm {
		font-size: 0.5625rem;
		color: var(--color-text-muted);
	}

	.legend {
		margin-top: var(--space-3);
		max-width: 62ch;
		font-size: 0.6875rem;
		line-height: 1.6;
		color: var(--color-text-muted);
	}

	.detail {
		padding: var(--space-4);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		height: fit-content;
	}

	.detail__heading {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--color-text-primary);
	}

	.detail__facts {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		margin: var(--space-4) 0;
	}

	.detail__facts dt {
		font-size: 0.5625rem;
		text-transform: uppercase;
		letter-spacing: 0.09em;
		color: var(--color-text-muted);
	}

	.detail__facts dd {
		margin: 1px 0 0;
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-primary);
	}

	.bars {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.bars__row {
		display: grid;
		grid-template-columns: 62px 1fr auto;
		align-items: center;
		gap: var(--space-2);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.bars__fill {
		height: 6px;
		border-radius: 3px;
		background: var(--color-indigo);
	}

	.bars__fill--action {
		background: var(--color-indigo-soft);
	}

	.bars__fill--structure {
		background: var(--color-accent-muted);
	}

	.bars__value {
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
	}

	.detail__labels {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}

	.detail__labels li {
		padding: 2px var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		font-size: 0.625rem;
		color: var(--color-text-secondary);
	}

	.detail__cast {
		margin-top: var(--space-3);
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.detail__go {
		margin-top: var(--space-4);
		padding: var(--space-2) var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: 0.75rem;
		color: var(--color-text-secondary);
	}

	.detail__go:hover {
		border-color: var(--color-accent);
		color: var(--color-text-primary);
	}

	.compare {
		padding-top: var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
	}

	.compare__head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.compare select {
		height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.75rem;
	}

	.compare__totals {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-5);
		margin: var(--space-3) 0;
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
	}

	.compare__rows {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.compare__row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
	}

	.compare__scene {
		font-size: 0.75rem;
		color: var(--color-text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.compare__delta {
		flex: none;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.compare__delta.is-up {
		color: var(--color-accent-bright);
	}

	.compare__delta.is-down {
		color: var(--color-text-muted);
	}

	@media (min-width: 1100px) {
		.split {
			grid-template-columns: minmax(0, 1fr) 320px;
		}
	}
</style>
