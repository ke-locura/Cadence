<script lang="ts">
	import { onMount } from 'svelte';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import ThemeToggle from '$lib/components/ui/ThemeToggle.svelte';
	import {
		homeRoute,
		newScreenplayFromTemplateRoute,
		newScreenplayRoute,
		projectOpenRoute,
		projectsRoute
	} from '$lib/navigation/routes';
	import { listStoredProjects } from '$lib/stores/project-store';
	import { activeProjects, recentProjects, sortByRecency } from '$lib/project/library';
	import { formatCardLabel, relativeTime, type Project } from '$lib/project/types';
	import { PROJECT_TEMPLATES } from '$lib/data/project-templates';
	import { STAGE_LABELS } from '$lib/craft/stages';
	import { documentsRepo, sessionsRepo } from '$lib/db';
	import type { WritingPulse } from '$lib/db/repositories/sessions';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	/**
	 * The desk.
	 *
	 * A writer opens this every day, so it is arranged the way a desk is: the
	 * thing they were working on is in front of them, the means to start
	 * something new is within reach, and everything else is on the shelf behind.
	 *
	 * Two rules govern what appears here. Every value is real - a page count, a
	 * scene heading, a stage the screenplay actually reached - because a desk that
	 * shows plausible numbers is worse than one that shows none. And nothing is
	 * here to advertise the application to somebody who has already opened it.
	 */

	type LoadState = 'loading' | 'ready' | 'error';

	let loadState = $state<LoadState>('loading');
	let loadError = $state('');
	let projects = $state<Project[]>([]);
	let pulse = $state<WritingPulse>({ wordsToday: 0, activeMsToday: 0, streakDays: 0 });
	/** The last slugline of the screenplay being continued. Null until read. */
	let lastScene = $state<string | null>(null);

	async function loadHome(): Promise<void> {
		loadState = 'loading';
		loadError = '';
		lastScene = null;
		try {
			// Home is the working desk: what is archived or in the trash has been
			// deliberately set aside and does not greet the writer here.
			const [stored, writingPulse] = await Promise.all([
				listStoredProjects(),
				sessionsRepo.computeWritingPulse()
			]);
			projects = sortByRecency(
				activeProjects(stored).filter((project) => project.projectType === 'screenplay')
			);
			pulse = writingPulse;
			loadState = 'ready';

			// One extra read, for one project, to name the scene the writer stopped
			// on. It happens after the page is usable and never blocks it: a desk
			// that waits on a document read to show anything is a slow desk.
			void readLastScene();
		} catch (error) {
			logInternalError('dashboard-load', error);
			loadError = storageFailureMessage(error, 'Your recent projects could not be loaded.');
			loadState = 'error';
		}
	}

	async function readLastScene(): Promise<void> {
		const project = projects[0];
		if (!project) return;
		try {
			const document = await documentsRepo.getDocument(project.documentId);
			if (!document) return;
			// The last heading in document order, which is where the pages currently
			// end. Read directly rather than through scene derivation: this needs one
			// string, not the whole scene model.
			for (let index = document.elements.length - 1; index >= 0; index -= 1) {
				const element = document.elements[index];
				if (element.type === 'scene_heading' && element.text.trim()) {
					lastScene = element.text.trim();
					return;
				}
			}
		} catch (error) {
			// A desk that cannot name the last scene still works. Logged, not shown.
			logInternalError('dashboard-load', error);
		}
	}

	onMount(loadHome);

	const continueProject = $derived(projects[0] ?? null);
	/** The shelf behind the desk: recent work that is not the thing in hand. */
	const shelf = $derived(recentProjects(projects, 5).filter((p) => p.id !== continueProject?.id));

	const activeMinutesToday = $derived(Math.round(pulse.activeMsToday / 60000));
	const hasPulse = $derived(pulse.wordsToday > 0 || pulse.streakDays > 0);

	/**
	 * The greeting tracks the actual hour rather than saying "Welcome back" at
	 * 3am, which is exactly when a screenwriter is most likely to be here.
	 */
	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		if (hour < 5) return 'Still up';
		if (hour < 12) return 'Good morning';
		if (hour < 18) return 'Good afternoon';
		return 'Good evening';
	});

	const today = $derived(
		new Date().toLocaleDateString(undefined, {
			weekday: 'long',
			month: 'long',
			day: 'numeric'
		})
	);

	/**
	 * The templates, from the one template system that exists.
	 *
	 * Named exactly as `PROJECT_TEMPLATES` names them. Cadence has a TV Episode
	 * template and does not have separate drama and comedy templates, so this
	 * offers what it can actually build.
	 */
	const templates = $derived(PROJECT_TEMPLATES.filter((template) => template.format !== 'blank'));

	/** What a card says about where a screenplay has got to. */
	function stageLabel(project: Project): string {
		return STAGE_LABELS[project.productionStage];
	}
</script>

<svelte:head>
	<title>Home · Cadence</title>
	<meta name="description" content="A quiet writing desk for your local screenplays." />
</svelte:head>

<!-- No orb. The desk is lit by what is on it. -->
<AppShell orb={false}>
	{#snippet sidebar({ close })}
		<Sidebar onNavigate={close} />
	{/snippet}

	{#snippet children({ openMenu })}
		<header class="topline">
			<IconButton label="Open navigation" onclick={openMenu}>
				<Icon name="menu" size={20} />
			</IconButton>
			<a class="topline__brand" href={homeRoute()} aria-label="Cadence home">
				<Wordmark size="sm" decorative />
			</a>
			<ThemeToggle />
		</header>

		<main class="desk">
			<div class="desk__inner">
				<!--
					A working header, not a hero. It names the day and, when there is
					recorded work, what the writer has already done today. Both are facts
					they would otherwise have to go and look up.
				-->
				<header class="deskhead">
					<div>
						<p class="deskhead__greeting">{greeting}.</p>
						<p class="deskhead__date">{today}</p>
					</div>
					{#if loadState === 'ready' && hasPulse}
						<dl class="deskhead__pulse">
							{#if pulse.wordsToday > 0}
								<div>
									<dt>Today</dt>
									<dd>
										{pulse.wordsToday.toLocaleString()} words{#if activeMinutesToday > 0}<span
												>&nbsp;· {activeMinutesToday}m</span
											>{/if}
									</dd>
								</div>
							{/if}
							{#if pulse.streakDays > 0}
								<div>
									<dt>Streak</dt>
									<dd>{pulse.streakDays} {pulse.streakDays === 1 ? 'day' : 'days'}</dd>
								</div>
							{/if}
						</dl>
					{/if}
				</header>

				{#if loadState === 'loading'}
					<div class="skeleton" role="status" aria-label="Opening your desk">
						<span class="skeleton__bar skeleton__bar--tall"></span>
						<span class="skeleton__bar"></span>
					</div>
				{:else if loadState === 'error'}
					<div class="notice" role="alert">
						<span>{loadError}</span>
						<button type="button" onclick={loadHome}>Retry</button>
					</div>
				{:else if continueProject}
					<!-- The script in hand. -->
					<section class="continue" aria-labelledby="continue-heading">
						<h2 class="section__title" id="continue-heading">Continue writing</h2>
						<article class="script">
							<div class="script__page" aria-hidden="true"></div>
							<div class="script__body">
								<p class="script__format">
									{formatCardLabel[continueProject.format]}
									<span class="script__sep">·</span>
									{stageLabel(continueProject)}
								</p>
								<h3 class="script__title">{continueProject.title}</h3>
								<p class="script__stats">
									{continueProject.pageCount} pages
									<span class="script__sep">·</span>
									{continueProject.estimatedRuntimeMinutes} min on screen
								</p>

								{#if continueProject.description}
									<p class="script__logline">{continueProject.description}</p>
								{/if}

								<dl class="script__facts">
									{#if lastScene}
										<div>
											<dt>Last scene</dt>
											<dd class="script__slug">{lastScene}</dd>
										</div>
									{/if}
									<div>
										<dt>Last edited</dt>
										<dd>{relativeTime(continueProject.updatedAt)}</dd>
									</div>
								</dl>

								<a class="resume" href={projectOpenRoute(continueProject.id)}>
									Resume writing
									<span class="resume__arrow" aria-hidden="true">→</span>
								</a>
							</div>
						</article>
					</section>
				{:else}
					<!-- Nothing written yet. Compact, and about starting. -->
					<section class="blank" aria-labelledby="blank-heading">
						<h2 class="section__title" id="blank-heading">Nothing written yet</h2>
						<p class="blank__lead">
							Everything you write stays on this device, from the first slugline to the shooting
							draft.
						</p>
					</section>
				{/if}

				<!-- One place to start something. No second call to action. -->
				<section class="start" aria-labelledby="start-heading">
					<h2 class="section__title" id="start-heading">New script</h2>
					<ul class="start__grid">
						{#each templates as template (template.format)}
							<li>
								<a class="preset" href={newScreenplayFromTemplateRoute(template.format)}>
									<span class="preset__plus" aria-hidden="true">+</span>
									<span class="preset__text">
										<span class="preset__name">{template.name}</span>
										<span class="preset__note">{template.description}</span>
									</span>
								</a>
							</li>
						{/each}
						<li>
							<a class="preset preset--quiet" href={newScreenplayRoute()}>
								<span class="preset__plus" aria-hidden="true">+</span>
								<span class="preset__text">
									<span class="preset__name">Blank screenplay</span>
									<span class="preset__note">An empty page. Start writing immediately.</span>
								</span>
							</a>
						</li>
					</ul>
				</section>

				{#if loadState === 'ready' && shelf.length > 0}
					<section class="shelf" aria-labelledby="shelf-heading">
						<div class="section__head">
							<h2 class="section__title" id="shelf-heading">Recent drafts</h2>
							<a class="section__link" href={projectsRoute()}>
								All projects <span aria-hidden="true">→</span>
							</a>
						</div>
						<ul class="shelf__list">
							{#each shelf as project (project.id)}
								<li>
									<a class="draft" href={projectOpenRoute(project.id)}>
										<span class="draft__spine" aria-hidden="true"></span>
										<span class="draft__main">
											<span class="draft__title">{project.title}</span>
											<span class="draft__meta">
												{formatCardLabel[project.format]}
												<span class="script__sep">·</span>
												{project.pageCount} pages
												<span class="script__sep">·</span>
												{stageLabel(project)}
											</span>
										</span>
										<span class="draft__when">{relativeTime(project.updatedAt)}</span>
										<span class="draft__arrow" aria-hidden="true">→</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>
		</main>
	{/snippet}
</AppShell>

<style>
	.topline {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 62px;
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid color-mix(in srgb, var(--color-border-subtle) 70%, transparent);
		background: var(--color-surface-1);
	}

	.topline__brand {
		display: inline-flex;
		color: inherit;
	}

	.topline :global(.theme-toggle) {
		margin-left: auto;
	}

	/*
	 * A quiet room.
	 *
	 * No gradient, no glow, no floating shapes. The surfaces are flat and dark and
	 * the interest comes from the type and the spacing, which is what a desk lit
	 * by one lamp actually looks like. Indigo appears on exactly two things on
	 * this page: the primary action, and whatever has focus.
	 */
	.desk {
		flex: 1;
		padding: clamp(var(--space-6), 3vw, var(--space-10)) clamp(var(--space-4), 4vw, var(--space-12))
			var(--space-16);
	}

	.desk__inner {
		width: min(100%, 1080px);
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: clamp(var(--space-8), 4vw, var(--space-12));
	}

	/* Header */

	.deskhead {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		padding-bottom: var(--space-5);
		border-bottom: 1px solid color-mix(in srgb, var(--color-border-subtle) 60%, transparent);
	}

	.deskhead__greeting {
		font-size: var(--text-lg);
		font-weight: var(--weight-medium);
		letter-spacing: -0.02em;
		color: var(--color-text-primary);
	}

	.deskhead__date {
		margin-top: 2px;
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	.deskhead__pulse {
		display: flex;
		gap: var(--space-8);
	}

	.deskhead__pulse dt {
		font-size: var(--text-2xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.deskhead__pulse dd {
		margin-top: 2px;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	/* Sections */

	.section__title {
		font-size: var(--text-2xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.section__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
	}

	.section__link {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		transition: color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.section__link:hover {
		color: var(--color-text-primary);
	}

	.continue,
	.start,
	.shelf,
	.blank {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	/* The script in hand */

	/*
	 * A page on a desk, suggested rather than illustrated: one lighter edge down
	 * the left where a title page would catch the lamp, and nothing else. The
	 * card's weight comes from the type inside it.
	 */
	.script {
		position: relative;
		display: flex;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		overflow: hidden;
	}

	.script__page {
		flex: none;
		width: 6px;
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--color-paper) 34%, transparent),
			color-mix(in srgb, var(--color-paper) 8%, transparent)
		);
	}

	.script__body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		padding: clamp(var(--space-5), 3vw, var(--space-8));
	}

	.script__format {
		font-size: var(--text-2xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.script__sep {
		opacity: 0.5;
	}

	.script__title {
		font-size: clamp(1.5rem, 1.1rem + 1.6vw, 2.25rem);
		font-weight: var(--weight-semibold);
		line-height: 1.1;
		letter-spacing: -0.035em;
		color: var(--color-text-primary);
	}

	.script__stats {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.script__logline {
		max-width: 62ch;
		font-size: var(--text-sm);
		line-height: 1.6;
		color: var(--color-text-secondary);
		text-wrap: pretty;
	}

	.script__facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-8);
		margin-top: var(--space-1);
	}

	.script__facts dt {
		font-size: var(--text-2xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.script__facts dd {
		margin-top: 3px;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	/* A slugline, set in the typeface the screenplay itself uses. */
	.script__slug {
		font-family: var(--sp-font);
		letter-spacing: 0.01em;
		color: var(--color-text-primary);
	}

	/* The one primary action on the page, and the only filled indigo on it. */
	.resume {
		display: inline-flex;
		align-items: center;
		gap: var(--space-3);
		height: 46px;
		margin-top: var(--space-2);
		padding: 0 var(--space-6);
		border: 1px solid color-mix(in srgb, var(--color-indigo-soft) 42%, transparent);
		border-radius: var(--radius-full);
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		color: #fff;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		white-space: nowrap;
		transition:
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			transform var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.resume:hover {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 70%, transparent);
		transform: translateY(-1px);
	}

	.resume__arrow {
		transition: transform var(--motion-duration-standard) var(--motion-ease-spring);
	}

	.resume:hover .resume__arrow {
		transform: translateX(3px);
	}

	/* Start */

	.start__grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
		gap: var(--space-3);
	}

	.preset {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		height: 100%;
		padding: var(--space-4) var(--space-5);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
		color: var(--color-text-primary);
		transition:
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			background-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.preset:hover,
	.preset:focus-visible {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 45%, var(--color-border-strong));
		background: var(--color-surface-2);
	}

	.preset__plus {
		flex: none;
		font-size: var(--text-md);
		line-height: 1.2;
		color: var(--color-accent-bright);
	}

	.preset__text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.preset__name {
		font-size: var(--text-base);
		font-weight: var(--weight-medium);
		letter-spacing: -0.015em;
	}

	/*
	 * Secondary rather than muted, on the evidence of an axe run: muted on the
	 * light surface measured 4.49:1 against AA's 4.5:1. The description of what a
	 * preset builds is the text that decides which one the writer picks, so it is
	 * the last thing that should be hard to read.
	 */
	.preset__note {
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.preset--quiet .preset__plus {
		color: var(--color-text-muted);
	}

	/* The shelf */

	.shelf__list {
		display: flex;
		flex-direction: column;
	}

	.draft {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 64px;
		padding: var(--space-3) var(--space-3) var(--space-3) 0;
		border-top: 1px solid color-mix(in srgb, var(--color-border-subtle) 70%, transparent);
		color: inherit;
		transition: background-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.shelf__list li:last-child .draft {
		border-bottom: 1px solid color-mix(in srgb, var(--color-border-subtle) 70%, transparent);
	}

	.draft:hover {
		background: var(--color-surface-1);
	}

	/* The edge of a script in a stack. */
	.draft__spine {
		flex: none;
		align-self: stretch;
		width: 3px;
		margin: var(--space-2) 0;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--color-paper) 20%, transparent);
	}

	.draft:hover .draft__spine {
		background: var(--color-accent);
	}

	.draft__main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.draft__title {
		overflow: hidden;
		font-size: var(--text-base);
		font-weight: var(--weight-medium);
		letter-spacing: -0.02em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.draft__meta {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		font-variant-numeric: tabular-nums;
	}

	.draft__when {
		flex: none;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.draft__arrow {
		flex: none;
		width: 1em;
		color: var(--color-accent);
		opacity: 0;
		transition: opacity var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.draft:hover .draft__arrow,
	.draft:focus-visible .draft__arrow {
		opacity: 1;
	}

	/* Empty, loading, error */

	.blank__lead {
		max-width: 52ch;
		font-size: var(--text-sm);
		line-height: 1.6;
		color: var(--color-text-secondary);
	}

	.skeleton {
		display: grid;
		gap: var(--space-3);
	}

	.skeleton__bar {
		display: block;
		height: 44px;
		border-radius: var(--radius-lg);
		background: var(--color-surface-1);
	}

	.skeleton__bar--tall {
		height: 200px;
	}

	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-5);
		border: 1px solid color-mix(in srgb, var(--color-danger) 45%, transparent);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--color-danger) 8%, transparent);
		color: var(--color-danger);
		font-size: var(--text-sm);
	}

	.notice button {
		font-weight: var(--weight-semibold);
		color: inherit;
	}

	@media (min-width: 1024px) {
		.topline {
			display: none;
		}
	}

	/*
	 * The card is deliberately left as a single column.
	 *
	 * A two-column version was built and rendered: the facts moved to the right
	 * edge to fill the space beside the title. It was worse in two ways that only
	 * showed up on screen. As grid items the children stretch, so the Resume pill
	 * ran the full width of the column and stopped reading as a button. And
	 * "Last scene" ended up far from the title it describes, which is the
	 * proximity rule broken to solve a cosmetic complaint about empty space.
	 *
	 * Space to the right of a hero object is not a defect. Filling it was.
	 */

	/*
	 * On a phone the script comes first and everything narrows. The shelf loses
	 * its timestamps rather than its titles: which script it is matters more on a
	 * small screen than when it was last touched.
	 */
	@media (max-width: 620px) {
		.deskhead__pulse {
			gap: var(--space-6);
		}

		.draft__when {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.resume,
		.resume__arrow,
		.preset,
		.draft,
		.draft__arrow {
			transition: none;
		}

		.resume:hover {
			transform: none;
		}
	}
</style>
