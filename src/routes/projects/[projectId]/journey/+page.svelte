<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, state, copy, handlers and the doc comments below are verbatim from the
	SSR region in entries/pages/projects/_projectId_/journey/_page.svelte.js. The
	style block is recovered from 9.rr6KxTYi.css by its svelte-1nv179x scope hash.

	`$effect` on the id is restored rather than recovered: SSR does not run
	effects, so whatever drove `load()` left no trace. It follows the pattern the
	tree's other id-bound routes use.

	`estimateRuntime` is imported from `runtime/estimate` by explicit path. That is
	the engine the recovered generation called here - the object options signature
	in the bundle proves it, and `craft/insights` types against the same module.
	Neither engine is modified; the older `runtime.ts` remains what
	`$lib/screenplay` exports for every other consumer.
-->
<script lang="ts">
	import { page } from '$app/state';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import LinkButton from '$lib/components/ui/LinkButton.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import StageTimeline from '$lib/components/journey/StageTimeline.svelte';
	import StagePill from '$lib/components/journey/StagePill.svelte';
	import StageConfirmationDialog from '$lib/components/journey/StageConfirmationDialog.svelte';
	import WritingInsights from '$lib/components/journey/WritingInsights.svelte';
	import { CraftState } from '$lib/craft/state.svelte';
	import { readCraftSignals, milestoneTitle } from '$lib/craft/signals';
	import { deriveInsights, sampleFromEstimate, type CraftInsight } from '$lib/craft/insights';
	import { stageThemeStyle } from '$lib/craft/stage-theme';
	import { STAGE_LABELS, STAGE_DESCRIPTIONS, type ProductionStage } from '$lib/craft/stages';
	import { estimateRuntime } from '$lib/screenplay/runtime/estimate';
	import { loadWorkspaceData } from '$lib/stores/project-store';
	import { projectsRepo, filmographyRepo, snapshotsRepo } from '$lib/db';
	import { relativeTime, type Project } from '$lib/project/types';
	import { projectOpenRoute, filmographyRoute } from '$lib/navigation/routes';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	type LoadState = 'loading' | 'ready' | 'error';

	let status = $state<LoadState>('loading');
	let errorMessage = $state('');
	let project = $state<Project | null>(null);
	let insights = $state<CraftInsight[]>([]);
	let historyDepth = $state(0);
	let shelved = $state(false);

	/**
	 * A local craft state rather than the editor's singleton.
	 *
	 * This page assesses the project once, to show it. It must not become a
	 * second writer into the same record while the editor may be open in another
	 * tab, so it persists nothing and the confirmation below writes through the
	 * repository directly.
	 */
	const craft = new CraftState();

	const projectId = $derived(page.params.projectId ?? '');
	const themeStyle = $derived(stageThemeStyle(craft.stage));

	/** Newest first, and only what the writer would recognise as an event. */
	const recentLog = $derived(
		[...craft.craftLog]
			.filter((entry) => entry.milestoneClass !== 'silent')
			.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
			.slice(0, 8)
	);

	async function load(id: string): Promise<void> {
		status = 'loading';
		errorMessage = '';
		try {
			const result = await loadWorkspaceData(id);
			if (!result.ok) {
				errorMessage = result.error;
				status = 'error';
				return;
			}
			project = result.project;
			shelved = result.project.filmographyEntryId !== null;
			const sessions = await snapshotsRepo.listSnapshots(result.document.id).catch(() => []);
			const signals = readCraftSignals({
				title: result.project.title,
				description: result.project.description,
				document: result.document,
				knownPageCount: result.project.pageCount,
				sessionCount: result.project.sessionCount,
				isLocked: result.project.isLocked,
				isCompleted: result.project.isCompleted,
				draftBaseline: result.project.draftBaseline
			});
			craft.open({
				projectId: result.project.id,
				stage: result.project.productionStage,
				stageHistory: result.project.stageHistory,
				craftLog: result.project.craftLog,
				signals
			});
			if (result.project.enableInsights) {
				const samples = sessions
					.slice(-6)
					.map((snapshot) =>
						sampleFromEstimate(
							estimateRuntime(snapshot.document, { pageCount: snapshot.pageCount }),
							snapshot.createdAt
						)
					);
				historyDepth = samples.length;
				insights = deriveInsights(samples);
			}
			status = 'ready';
		} catch (error) {
			logInternalError('dashboard-load', error);
			errorMessage = storageFailureMessage(error, 'This project could not be opened.');
			status = 'error';
		}
	}

	async function persistCraft(): Promise<void> {
		if (!project) return;
		try {
			await projectsRepo.saveCraftState(project.id, craft.snapshotPatch());
		} catch (error) {
			logInternalError('craft-state-save', error);
		}
	}

	async function confirmStage(stage: ProductionStage): Promise<void> {
		craft.confirmStage(stage);
		await persistCraft();
	}

	async function toggleLock(): Promise<void> {
		craft.setLocked(!craft.signals.isLocked, false);
		craft.apply({ ...craft.signals }, 'confirmation');
		await persistCraft();
	}

	async function toggleInsights(): Promise<void> {
		if (!project) return;
		const next = !project.enableInsights;
		await projectsRepo.setInsightsEnabled(project.id, next);
		project = { ...project, enableInsights: next };
		if (next) await load(project.id);
		else insights = [];
	}

	/**
	 * Put the finished screenplay on the shelf.
	 *
	 * Explicit, and only offered once the writer has said the work is complete.
	 * Cadence does not decide that a screenplay belongs in somebody's filmography.
	 */
	async function addToFilmography(): Promise<void> {
		if (!project) return;
		try {
			const revisionCount = await snapshotsRepo
				.listSnapshots(project.documentId)
				.then((list) => list.length)
				.catch(() => 0);
			const entryId = await filmographyRepo.upsertProjectEntry({
				projectId: project.id,
				title: project.title,
				genre: null,
				kind: 'screenplay',
				runtime: project.estimatedRuntimeMinutes,
				pages: project.pageCount,
				completedAt: new Date().toISOString(),
				year: null,
				stage: craft.stage,
				revisionCount,
				writingDuration: null,
				status: STAGE_LABELS[craft.stage],
				sortOrder: 0
			});
			await projectsRepo.setProjectFilmographyEntry(project.id, entryId);
			project = { ...project, filmographyEntryId: entryId };
			shelved = true;
		} catch (error) {
			logInternalError('filmography', error);
			errorMessage = storageFailureMessage(error, 'That could not be added to your filmography.');
		}
	}

	$effect(() => {
		const id = projectId;
		if (id) void load(id);
	});
</script>

<svelte:head>
	<title>{project ? `${project.title} · Journey` : 'Journey'} · Cadence</title>
</svelte:head>

<AppShell>
	{#snippet sidebar({ close })}
		<Sidebar onNavigate={close} />
	{/snippet}
	{#snippet children({ openMenu })}
		<Topbar title="Production journey" onMenu={openMenu} />
		<div class="journey" style={themeStyle}>
			{#if status === 'loading'}
				<p class="journey__note">Opening this project.</p>
			{:else if status === 'error' || !project}
				<p class="journey__note journey__note--error">{errorMessage}</p>
			{:else}
				<header class="journey__head">
					<div class="journey__heading">
						<p class="journey__eyebrow">{project.title}</p>
						<h1 class="journey__stage">{STAGE_LABELS[craft.stage]}</h1>
						<p class="journey__meaning">{STAGE_DESCRIPTIONS[craft.stage]}</p>
					</div>
					<div class="journey__actions">
						<LinkButton variant="secondary" href={projectOpenRoute(project.id)}>
							Open screenplay
						</LinkButton>
						<LinkButton variant="ghost" href={filmographyRoute()}>Filmography</LinkButton>
					</div>
				</header>

				<Card>
					<div class="journey__panel">
						<StageTimeline stage={craft.stage} reachedAt={(step) => craft.reachedAt(step)} />
					</div>
				</Card>

				<div class="journey__columns">
					<Card>
						<div class="journey__panel">
							<h2 class="journey__panel-title">Craft log</h2>
							{#if recentLog.length === 0}
								<p class="journey__empty">Nothing recorded yet.</p>
							{:else}
								<ul class="journey__log">
									{#each recentLog as entry (entry.milestoneKey + entry.occurredAt)}
										<li class="journey__log-row">
											<span class="journey__log-name">{milestoneTitle(entry.milestoneKey)}</span>
											<span class="journey__log-when">{relativeTime(entry.occurredAt)}</span>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					</Card>

					<Card>
						<div class="journey__panel">
							<div class="journey__panel-head">
								<h2 class="journey__panel-title">Observations</h2>
								<Button variant="ghost" size="sm" onclick={toggleInsights}>
									{project.enableInsights ? 'Turn off' : 'Turn on'}
								</Button>
							</div>
							{#if project.enableInsights}
								<WritingInsights {insights} hasEnoughHistory={historyDepth >= 3} />
							{:else}
								<p class="journey__empty">
									Off. When on, Cadence notes how the screenplay has changed across recent sessions.
									It never notifies you.
								</p>
							{/if}
						</div>
					</Card>
				</div>

				<Card>
					<div class="journey__panel">
						<h2 class="journey__panel-title">Script state</h2>
						<div class="journey__state">
							<StagePill stage={craft.stage} size="md" />
							<Button variant={craft.signals.isLocked ? 'secondary' : 'ghost'} onclick={toggleLock}>
								{craft.signals.isLocked ? 'Unlock pages' : 'Lock pages'}
							</Button>
							{#if craft.signals.isCompleted && !shelved}
								<Button variant="primary" onclick={addToFilmography}>Add to filmography</Button>
							{:else if shelved}
								<span class="journey__shelved">On your filmography</span>
							{/if}
						</div>
						<p class="journey__empty">
							Locking pages fixes scene numbers so revisions can be tracked against them. It changes
							nothing about the text.
						</p>
					</div>
				</Card>
			{/if}
		</div>
	{/snippet}
</AppShell>

{#if craft.pendingConfirmation}
	<StageConfirmationDialog
		stage={craft.pendingConfirmation}
		onconfirm={confirmStage}
		ondecline={() => craft.declineStage()}
	/>
{/if}

<style>
	.journey {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		width: 100%;
		max-width: 1180px;
		margin: 0 auto;
		padding: calc(var(--space-8) * var(--stage-padding-scale, 1)) var(--space-6) var(--space-16);
	}

	.journey__head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
	}

	.journey__eyebrow {
		font-size: var(--text-xs);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		overflow-wrap: anywhere;
	}

	.journey__stage {
		margin-top: var(--space-1);
		font-size: var(--text-2xl);
		font-weight: var(--weight-bold);
		letter-spacing: var(--stage-heading-tracking, -0.03em);
		transition: letter-spacing var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.journey__meaning {
		margin-top: var(--space-1);
		font-size: var(--text-base);
		color: var(--color-text-secondary);
		text-wrap: pretty;
	}

	.journey__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.journey__columns {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
		gap: var(--space-4);
	}

	.journey__panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: calc(var(--space-5) * var(--stage-padding-scale, 1));
	}

	.journey__panel-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.journey__panel-title {
		font-size: var(--text-3xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.journey__log {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.journey__log-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.journey__log-name {
		font-size: var(--text-sm);
		color: var(--color-text-primary);
	}

	.journey__log-when {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		font-variant-numeric: tabular-nums;
	}

	.journey__state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}

	.journey__shelved {
		font-size: var(--text-xs);
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--color-accent-bright);
	}

	.journey__empty,
	.journey__note {
		font-size: var(--text-sm);
		color: var(--color-text-muted);
		text-wrap: pretty;
	}

	.journey__note--error {
		color: var(--color-danger);
	}
</style>
