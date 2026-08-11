<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Fully recovered: markup, props, comments, the fact list and its filtering, the
	middle-dot metadata line, the "Written elsewhere" marker and the Card wrapper are
	verbatim from the SSR region. There is no interactive behaviour in this
	component, so nothing needed inferring. The style block is extracted from
	_page.CttP2PJ2.css by its svelte-1m9xq4t scope hash, which that stylesheet
	shares with the filmography route.
-->
<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import Card from '$lib/components/ui/Card.svelte';
	import StagePill from '$lib/components/journey/StagePill.svelte';
	import {
		FILMOGRAPHY_KIND_LABELS,
		filmographyYear,
		writingDurationLabel,
		type FilmographyEntry
	} from '$lib/craft/filmography';
	import { runtimeLabel } from '$lib/project/types';

	interface Props {
		entry: FilmographyEntry;
		/** Where the entry opens. Null for work written outside Cadence. */
		href: ResolvedPathname | null;
	}

	let { entry, href }: Props = $props();

	/**
	 * Only facts that exist. A card printing an empty Runtime row for a manual
	 * entry is advertising what the writer failed to supply.
	 */
	const facts = $derived(
		[
			entry.runtime !== null ? { label: 'Runtime', value: runtimeLabel(entry.runtime) } : null,
			entry.pages !== null ? { label: 'Pages', value: `${entry.pages}` } : null,
			entry.revisionCount !== null ? { label: 'Revisions', value: `${entry.revisionCount}` } : null,
			writingDurationLabel(entry.writingDuration)
				? { label: 'At the desk', value: writingDurationLabel(entry.writingDuration) as string }
				: null
		].filter((fact) => fact !== null)
	);

	const year = $derived(filmographyYear(entry));
</script>

<Card>
	<article class="film" data-testid="filmography-card">
		<header class="film__head">
			<h3 class="film__title">
				{#if href}
					<a class="film__open" {href}>{entry.title}</a>
				{:else}
					{entry.title}
				{/if}
			</h3>
			<p class="film__line">
				{[FILMOGRAPHY_KIND_LABELS[entry.kind], entry.genre, year].filter(Boolean).join(' · ')}
			</p>
		</header>

		<div class="film__badges">
			{#if entry.stage}
				<StagePill stage={entry.stage} />
			{/if}
			{#if entry.isManual}
				<span class="film__external">Written elsewhere</span>
			{/if}
		</div>

		{#if facts.length > 0}
			<dl class="film__facts">
				{#each facts as fact (fact.label)}
					<div class="film__fact">
						<dt>{fact.label}</dt>
						<dd>{fact.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}
	</article>
</Card>

<style>
	.film {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-5);
	}

	.film__title {
		font-size: var(--text-lg);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.03em;
		overflow-wrap: anywhere;
		text-wrap: balance;
	}

	.film__open {
		color: inherit;
	}

	.film__open:hover {
		color: var(--color-accent-bright);
	}

	.film__line {
		margin-top: var(--space-1);
		font-size: var(--text-xs);
		letter-spacing: 0.03em;
		color: var(--color-text-muted);
	}

	.film__badges {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.film__external {
		font-size: var(--text-3xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.film__facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-5);
		margin-top: auto;
	}

	.film__fact {
		display: flex;
		flex-direction: column;
		gap: var(--space-0-5);
	}

	.film__fact dt {
		font-size: var(--text-3xs);
		text-transform: uppercase;
		letter-spacing: 0.07em;
		color: var(--color-text-muted);
	}

	.film__fact dd {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--color-text-primary);
		font-variant-numeric: tabular-nums;
	}
</style>
