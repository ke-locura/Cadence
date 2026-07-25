<script lang="ts">
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import { relativeTime } from '$lib/project/types';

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
	<section class="stats__section" aria-labelledby="stats-doc">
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

	<section class="stats__section" aria-labelledby="stats-session">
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
