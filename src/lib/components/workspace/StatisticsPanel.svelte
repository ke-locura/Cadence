<script lang="ts">
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import { relativeTime } from '$lib/project/types';
	import {
		characterScreenTime,
		estimateRuntime,
		sceneRhythm,
		type RuntimeEstimate
	} from '$lib/screenplay';

	/**
	 * The script, measured. Every chart is drawn from the canonical document
	 * in front of the writer, so a bar that looks wrong is a fact about the
	 * script, not about the chart.
	 */

	interface Props {
		session: EditorSession;
	}

	let { session }: Props = $props();

	function formatDuration(ms: number): string {
		const totalMinutes = Math.floor(ms / 60000);
		if (totalMinutes < 1) return '< 1m';
		const hours = Math.floor(totalMinutes / 60);
		const minutes = totalMinutes % 60;
		return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
	}

	$effect(() => {
		void session.refreshSessionTotals();
	});

	const estimate = $derived<RuntimeEstimate>(
		estimateRuntime(session.document, session.statistics.pages)
	);
	const rhythm = $derived(sceneRhythm(session.document));
	const voices = $derived(characterScreenTime(session.document));
	const maxSceneWords = $derived(Math.max(1, ...rhythm.map((scene) => scene.words)));
	const maxVoiceShare = $derived(Math.max(0.0001, ...voices.map((voice) => voice.share)));

	const dialoguePercent = $derived(Math.round(estimate.dialogueDensity * 100));
	const actionPercent = $derived(Math.round(estimate.actionDensity * 100));
	/**
	 * Headings, cues, parentheticals and transitions are words too. Without
	 * this the bar silently left a gap the reader had no way to account for.
	 */
	const otherDensity = $derived(Math.max(0, 1 - estimate.dialogueDensity - estimate.actionDensity));
	const otherPercent = $derived(Math.round(otherDensity * 100));

	const documentStats = $derived([
		{ label: 'Total words', value: session.statistics.totalWords },
		{ label: 'Current pages', value: session.statistics.pages },
		{
			label: 'Scenes complete',
			value: `${session.statistics.completedScenes} / ${session.statistics.scenes}`
		},
		{ label: 'Estimated runtime', value: `${session.statistics.estimatedRuntimeMinutes} min` },
		{ label: 'Dialogue blocks', value: session.statistics.dialogueCount },
		{ label: 'Characters', value: session.statistics.characterCount }
	]);

	const sessionStats = $derived([
		{ label: 'Words written today', value: session.sessionTotals.wordsAddedToday },
		{ label: 'Pages added today', value: session.sessionTotals.pagesAddedToday },
		{ label: 'Active writing today', value: formatDuration(session.sessionTotals.todayActiveMs) },
		{ label: 'Current session', value: formatDuration(session.currentSessionMs) },
		{ label: 'Total writing time', value: formatDuration(session.sessionTotals.totalActiveMs) },
		{ label: 'Last saved', value: relativeTime(session.lastSavedAt) }
	]);
</script>

<div class="stats">
	{#if dialoguePercent + actionPercent > 0}
		<section class="stats__section motion-rise-sm" style="--motion-index:0">
			<h3 class="stats__heading">Where the words go</h3>
			<!-- Every word is accounted for, so the bar always reads full. -->
			<div
				class="split"
				role="img"
				aria-label={`Dialogue ${dialoguePercent} percent, action ${actionPercent} percent, headings and cues ${otherPercent} percent of all words`}
			>
				<span class="split__dialogue" style={`width:${estimate.dialogueDensity * 100}%`}></span>
				<span class="split__action" style={`width:${estimate.actionDensity * 100}%`}></span>
				<span class="split__other" style={`width:${otherDensity * 100}%`}></span>
			</div>
			<div class="split__legend" aria-hidden="true">
				<span><i class="split__dot split__dot--dialogue"></i>Dialogue {dialoguePercent}%</span>
				<span><i class="split__dot split__dot--action"></i>Action {actionPercent}%</span>
				{#if otherPercent > 0}
					<span><i class="split__dot split__dot--other"></i>Headings and cues {otherPercent}%</span>
				{/if}
			</div>
		</section>
	{/if}

	{#if rhythm.length > 1}
		<section class="stats__section motion-rise-sm" style="--motion-index:1">
			<h3 class="stats__heading">Scene rhythm</h3>
			<p class="stats__caption">
				Each bar is a scene, in order. Height is how much is written; the warmer the bar, the more
				of it is spoken.
			</p>
			<div class="rhythm" role="img" aria-label={`Word weight across ${rhythm.length} scenes`}>
				{#each rhythm as scene (scene.sceneId)}
					<span
						class="rhythm__bar"
						style={`--h:${Math.max(8, (scene.words / maxSceneWords) * 100)}%; --lean:${scene.dialogueShare}`}
						title={`${scene.heading}: ${scene.words} words, ${Math.round(scene.dialogueShare * 100)}% dialogue`}
					></span>
				{/each}
			</div>
		</section>
	{/if}

	{#if voices.length > 0}
		<section class="stats__section motion-rise-sm" style="--motion-index:2">
			<h3 class="stats__heading">Who speaks</h3>
			<ul class="voices">
				{#each voices as voice, index (voice.name)}
					<li class="voices__row" style={`--motion-index:${index}`}>
						<span class="voices__name">{voice.name}</span>
						<span class="voices__bar" aria-hidden="true">
							<span class="voices__fill" style={`width:${(voice.share / maxVoiceShare) * 100}%`}
							></span>
						</span>
						<span class="voices__meta">
							{Math.round(voice.share * 100)}% · {voice.scenes}
							{voice.scenes === 1 ? 'scene' : 'scenes'}
						</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section
		class="stats__section motion-rise-sm"
		style="--motion-index:3"
		aria-labelledby="stats-doc"
	>
		<h3 id="stats-doc" class="stats__heading">Document</h3>
		<dl class="stats__grid">
			{#each documentStats as stat (stat.label)}
				<div class="stats__cell">
					<dt>{stat.label}</dt>
					<dd>{stat.value}</dd>
				</div>
			{/each}
		</dl>
	</section>

	<section
		class="stats__section motion-rise-sm"
		style="--motion-index:4"
		aria-labelledby="stats-session"
	>
		<h3 id="stats-session" class="stats__heading">Writing sessions</h3>
		<dl class="stats__grid">
			{#each sessionStats as stat (stat.label)}
				<div class="stats__cell">
					<dt>{stat.label}</dt>
					<dd>{stat.value}</dd>
				</div>
			{/each}
		</dl>
	</section>
</div>

<style>
	.stats {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		padding: var(--space-4);
	}

	.stats__heading {
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
		margin-bottom: var(--space-3);
	}

	.stats__caption {
		margin: calc(-1 * var(--space-2)) 0 var(--space-3);
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-muted);
	}

	/* Dialogue and action split */

	.split {
		display: flex;
		height: 10px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.split__dialogue,
	.split__action,
	.split__other {
		height: 100%;
		transition: width var(--motion-duration-slow) var(--motion-ease-enter);
	}

	.split__other {
		background: var(--color-surface-3);
	}

	.split__dialogue {
		background: linear-gradient(90deg, var(--color-accent), var(--color-accent-bright));
	}

	.split__action {
		background: linear-gradient(90deg, var(--color-indigo), var(--color-indigo-soft));
	}

	.split__legend {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		margin-top: var(--space-2);
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.split__legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.split__dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}

	.split__dot--dialogue {
		background: var(--color-accent-bright);
	}

	.split__dot--action {
		background: var(--color-indigo);
	}

	.split__dot--other {
		background: var(--color-surface-3);
		border: 1px solid var(--color-border-default);
	}

	/* Scene rhythm */

	.rhythm {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 72px;
		padding: var(--space-2);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.rhythm__bar {
		flex: 1 1 0;
		min-width: 2px;
		height: var(--h);
		border-radius: 2px 2px 0 0;
		/* The lean decides the colour: action-heavy scenes sit indigo, spoken
		   scenes warm toward the accent. */
		background: color-mix(
			in srgb,
			var(--color-accent-bright) calc(var(--lean) * 100%),
			var(--color-indigo)
		);
		opacity: 0.85;
		transform-origin: bottom center;
		animation: rhythm-grow var(--motion-duration-slow) var(--motion-ease-enter) backwards;
		transition: height var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.rhythm__bar:hover {
		opacity: 1;
	}

	@keyframes rhythm-grow {
		from {
			transform: scaleY(0);
		}
	}

	/* Who speaks */

	.voices {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.voices__row {
		display: grid;
		grid-template-columns: minmax(64px, 0.6fr) 1fr auto;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-xs);
	}

	.voices__name {
		overflow: hidden;
		font-weight: var(--weight-semibold);
		letter-spacing: 0.02em;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-primary);
	}

	.voices__bar {
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.voices__fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--color-indigo), var(--color-accent));
		transform-origin: left center;
		animation: voices-grow var(--motion-duration-slow) var(--motion-ease-enter) backwards;
		animation-delay: calc(var(--motion-index, 0) * var(--motion-stagger));
		transition: width var(--motion-duration-standard) var(--motion-ease-standard);
	}

	@keyframes voices-grow {
		from {
			transform: scaleX(0);
		}
	}

	.voices__meta {
		color: var(--color-text-muted);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	/* Plain figures */

	.stats__grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
	}

	.stats__cell {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
	}

	.stats__cell dt {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.stats__cell dd {
		margin: 0;
		font-size: 1.25rem;
		font-weight: 600;
		letter-spacing: -0.02em;
		color: var(--color-text-primary);
	}
</style>
