<script lang="ts">
	import {
		estimateRuntime,
		formatRuntime,
		RUNTIME_PACE_COPY,
		type RuntimeEstimate
	} from '$lib/screenplay';
	import type { ScriptDocument } from '$lib/screenplay';

	/**
	 * Screen-time estimate for the open screenplay.
	 *
	 * The headline number counts up on mount so the panel reads as measuring
	 * something rather than printing a constant. The range and confidence sit
	 * directly beneath it, because an estimate presented without its uncertainty
	 * invites more trust than it has earned.
	 */

	interface Props {
		document: ScriptDocument;
		pageCount?: number;
		/** `full` is the workspace panel; `compact` is the overview summary. */
		variant?: 'full' | 'compact';
	}

	let { document: script, pageCount, variant = 'full' }: Props = $props();

	const estimate = $derived<RuntimeEstimate>(estimateRuntime(script, pageCount));
	const confidencePercent = $derived(Math.round(estimate.confidence * 100));
	/**
	 * How fast the script spends its material. Both rates divide by the
	 * estimate's own exact seconds, so they always agree with the headline
	 * number rather than with a rounded copy of it.
	 */
	const estimateMinutes = $derived(estimate.totalSeconds / 60);
	const wordsPerMinute = $derived(
		estimateMinutes > 0 ? Math.round(estimate.words / estimateMinutes) : 0
	);
	const pagesPerMinute = $derived(
		estimateMinutes > 0 ? Math.round((estimate.pages / estimateMinutes) * 100) / 100 : 0
	);

	let displayedMinutes = $state(0);

	/**
	 * Counts to the estimate over a fixed number of frames. Re-runs whenever the
	 * estimate changes, so an edit that adds a scene visibly moves the number.
	 */
	$effect(() => {
		const target = estimate.minutes;
		if (typeof window === 'undefined') {
			displayedMinutes = target;
			return;
		}
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduced || target === 0) {
			displayedMinutes = target;
			return;
		}

		const from = displayedMinutes;
		const start = performance.now();
		const duration = 640;
		let frame = 0;

		const step = (now: number) => {
			const progress = Math.min(1, (now - start) / duration);
			// Same decelerating shape as the motion tokens, so the count settles
			// rather than stopping.
			const eased = 1 - Math.pow(1 - progress, 3);
			displayedMinutes = Math.round(from + (target - from) * eased);
			if (progress < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	});

	const barWidth = (share: number) => `${Math.max(share * 100, share > 0 ? 1.5 : 0)}%`;
</script>

<div class={['runtime', `runtime--${variant}`]}>
	<header class="runtime__head">
		<h3 class="eyebrow">Estimated runtime</h3>
		<span class="runtime__pace" data-pace={estimate.pace}>{estimate.pace}</span>
	</header>

	<p class="runtime__value">
		<span class="runtime__minutes">{formatRuntime(displayedMinutes)}</span>
		<span class="sr-only">
			Estimated runtime {formatRuntime(estimate.minutes)}, {confidencePercent} percent confidence, between
			{estimate.rangeMinutes.low} and {estimate.rangeMinutes.high} minutes.
		</span>
	</p>

	<div class="runtime__meta" aria-hidden="true">
		<span>{estimate.rangeMinutes.low}&ndash;{estimate.rangeMinutes.high} min</span>
		<span class="runtime__dot">·</span>
		<span>{confidencePercent}% confidence</span>
	</div>

	<div class="runtime__confidence" aria-hidden="true">
		<span class="runtime__confidence-fill" style={`width:${confidencePercent}%`}></span>
	</div>

	{#if variant === 'full'}
		<p class="runtime__pace-copy">{RUNTIME_PACE_COPY[estimate.pace]}</p>

		<ul class="runtime__breakdown">
			{#each estimate.breakdown as entry, index (entry.label)}
				<li style={`--motion-index:${index}`} class="motion-rise-sm">
					<span class="runtime__breakdown-label">{entry.label}</span>
					<span class="runtime__bar">
						<span
							class="runtime__bar-fill"
							data-bucket={entry.label}
							style={`width:${barWidth(entry.share)}`}
						></span>
					</span>
					<span class="runtime__breakdown-value">{Math.round(entry.share * 100)}%</span>
				</li>
			{/each}
		</ul>

		<dl class="runtime__facts">
			<div>
				<dt>Pages</dt>
				<dd>{estimate.pages}</dd>
			</div>
			<div>
				<dt>Scenes</dt>
				<dd>{estimate.scenes}</dd>
			</div>
			<div>
				<dt>Avg scene</dt>
				<dd>{Math.round(estimate.averageSceneSeconds)}s</dd>
			</div>
			{#if wordsPerMinute > 0}
				<div>
					<dt>Words/min</dt>
					<dd>{wordsPerMinute}</dd>
				</div>
			{/if}
			{#if pagesPerMinute > 0}
				<div>
					<dt>Pages/min</dt>
					<dd>{pagesPerMinute}</dd>
				</div>
			{/if}
			{#if estimate.montageScenes > 0}
				<div>
					<dt>Montages</dt>
					<dd>{estimate.montageScenes}</dd>
				</div>
			{/if}
			{#if estimate.silentScenes > 0}
				<div>
					<dt>Silent beats</dt>
					<dd>{estimate.silentScenes}</dd>
				</div>
			{/if}
		</dl>

		<p class="runtime__note">Excludes titles and credits.</p>
	{/if}
</div>

<style>
	.runtime {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-5);
	}

	.runtime--compact {
		gap: var(--space-2);
		padding: var(--space-4);
	}

	.runtime__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.runtime__pace {
		padding: 3px var(--space-2);
		border-radius: var(--radius-full);
		border: 1px solid var(--color-border-default);
		font-size: 0.6875rem;
		font-weight: var(--weight-semibold);
		text-transform: capitalize;
		color: var(--color-text-secondary);
	}

	.runtime__pace[data-pace='brisk'] {
		border-color: color-mix(in srgb, var(--color-success) 45%, transparent);
		color: var(--color-success);
	}

	.runtime__pace[data-pace='measured'] {
		border-color: color-mix(in srgb, var(--color-warning) 45%, transparent);
		color: var(--color-warning);
	}

	.runtime__value {
		margin: 0;
	}

	.runtime__minutes {
		display: block;
		font-size: clamp(2rem, 1.4rem + 2vw, 2.75rem);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.05em;
		line-height: 1;
		color: var(--color-text-primary);
		/* Tabular figures keep the counting animation from shifting width. */
		font-variant-numeric: tabular-nums;
	}

	.runtime__meta {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.runtime__dot {
		opacity: 0.5;
	}

	.runtime__confidence {
		height: 3px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.runtime__confidence-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--color-indigo), var(--color-accent));
		transition: width var(--motion-duration-slow) var(--motion-ease-enter);
	}

	.runtime__pace-copy {
		font-size: var(--text-sm);
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.runtime__breakdown {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: var(--space-1);
	}

	.runtime__breakdown li {
		display: grid;
		grid-template-columns: 5.5rem 1fr 2.5rem;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.runtime__bar {
		height: 6px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		overflow: hidden;
	}

	.runtime__bar-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--color-accent-muted);
		transition: width var(--motion-duration-slow) var(--motion-ease-enter);
	}

	.runtime__bar-fill[data-bucket='Dialogue'] {
		background: linear-gradient(90deg, var(--color-accent), var(--color-accent-bright));
	}

	.runtime__bar-fill[data-bucket='Action'] {
		background: linear-gradient(90deg, var(--color-indigo), var(--color-indigo-soft));
	}

	.runtime__breakdown-value {
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: var(--color-text-muted);
	}

	.runtime__facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border-subtle);
	}

	.runtime__facts div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.runtime__facts dt {
		font-size: 0.625rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}

	.runtime__facts dd {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--color-text-primary);
	}

	.runtime__note {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}
</style>
