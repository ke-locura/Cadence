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
		newScreenplayRoute,
		projectOpenRoute,
		projectsRoute
	} from '$lib/navigation/routes';
	import { listStoredProjects } from '$lib/stores/project-store';
	import { activeProjects, recentProjects, sortByRecency } from '$lib/project/library';
	import { relativeTime, statusMeta, type Project } from '$lib/project/types';
	import { sessionsRepo } from '$lib/db';
	import type { WritingPulse } from '$lib/db/repositories/sessions';
	import AnimatedNumber from '$lib/components/ui/AnimatedNumber.svelte';
	import WritingPageIllustration from '$lib/components/motion/WritingPageIllustration.svelte';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	type LoadState = 'loading' | 'ready' | 'error';

	let loadState = $state<LoadState>('loading');
	let loadError = $state('');
	let projects = $state<Project[]>([]);
	let pulse = $state<WritingPulse>({ wordsToday: 0, activeMsToday: 0, streakDays: 0 });

	async function loadHome(): Promise<void> {
		loadState = 'loading';
		loadError = '';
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
		} catch (error) {
			logInternalError('dashboard-load', error);
			loadError = storageFailureMessage(error, 'Your recent projects could not be loaded.');
			loadState = 'error';
		}
	}

	/** Real recorded writing only; a desk with no sessions shows no pulse. */
	const hasPulse = $derived(pulse.wordsToday > 0 || pulse.streakDays > 0);
	const activeMinutesToday = $derived(Math.round(pulse.activeMsToday / 60000));

	onMount(loadHome);

	const continueProject = $derived(projects[0] ?? null);
	const recent = $derived(recentProjects(projects, 4));

	const totals = $derived({
		projects: projects.length,
		pages: projects.reduce((sum, project) => sum + project.pageCount, 0),
		minutes: projects.reduce((sum, project) => sum + project.estimatedRuntimeMinutes, 0),
		inRevision: projects.filter((project) => project.status === 'in-revision').length
	});

	/**
	 * The greeting is the one place the product speaks to the writer directly, so
	 * it tracks the actual hour rather than saying "Welcome back" at 3am.
	 */
	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		if (hour < 5) return 'Still up';
		if (hour < 12) return 'Good morning';
		if (hour < 18) return 'Good afternoon';
		return 'Good evening';
	});
</script>

<svelte:head>
	<title>Home · Cadence</title>
	<meta name="description" content="A quiet writing desk for your local screenplays." />
</svelte:head>

<AppShell>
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

		<main class="home">
			<div class="home__inner">
				<header class="hero">
					<div class="hero__lede motion-rise" style="--motion-index:0">
						<p class="eyebrow hero__eyebrow">{greeting}</p>
						<h1 class="hero__title">
							<span class="sr-only">Home</span>
							<span aria-hidden="true">
								Your desk at <Wordmark size="xl" gradient decorative mark={false} />
							</span>
						</h1>
						<p class="hero__lead">
							Everything you write stays on this device. Pick up where you left off, or start
							something new.
						</p>

						<nav class="actions" aria-label="Home actions">
							<a class="pill pill--primary" href={newScreenplayRoute()} aria-label="New Screenplay">
								<Icon name="script" size={18} />
								New screenplay
							</a>
							<a class="pill" href={projectsRoute()} aria-label="Open Projects">
								Open library
								<span class="pill__arrow" aria-hidden="true">→</span>
							</a>
						</nav>
					</div>

					<!-- The floating readouts. Every one is recorded work, never a
					     placeholder: a desk that has not been written at shows none. -->
					{#if loadState === 'ready'}
						<aside class="floaters" aria-label="Writing pulse">
							{#if hasPulse}
								<div class="floater floater--pulse motion-rise" style="--motion-index:2">
									<span class="floater__label">Today</span>
									<strong class="floater__value">
										<AnimatedNumber value={pulse.wordsToday} /><small>words</small>
									</strong>
									{#if activeMinutesToday > 0}
										<span class="floater__detail">{activeMinutesToday}m at the desk</span>
									{/if}
								</div>
							{/if}
							{#if pulse.streakDays > 0}
								<div class="floater motion-rise" style="--motion-index:3">
									<span class="floater__label">Streak</span>
									<strong class="floater__value">
										<AnimatedNumber value={pulse.streakDays} /><small
											>{pulse.streakDays === 1 ? 'day' : 'days'}</small
										>
									</strong>
								</div>
							{/if}
						</aside>
					{/if}
				</header>

				{#if loadState === 'loading'}
					<div class="skeleton motion-fade" role="status" aria-label="Loading your recent work">
						<span class="skeleton__bar skeleton__bar--wide"></span>
						<span class="skeleton__bar skeleton__bar--tall"></span>
						<span class="skeleton__bar"></span>
					</div>
				{:else if loadState === 'error'}
					<div class="notice" role="alert">
						<span>{loadError}</span>
						<button type="button" onclick={loadHome}>Retry</button>
					</div>
				{:else if continueProject}
					<section class="continue motion-rise" style="--motion-index:4">
						<p class="eyebrow continue__eyebrow">
							Continue writing <span>{relativeTime(continueProject.updatedAt)}</span>
						</p>
						<h2 class="sr-only">Continue writing</h2>
						<a
							class="continue__card"
							href={projectOpenRoute(continueProject.id)}
							aria-label={`Continue ${continueProject.title}`}
						>
							<span class="continue__glow" aria-hidden="true"></span>
							<span class="continue__body">
								<span class="tag tag--accent continue__status">
									{statusMeta[continueProject.status].label}
								</span>
								<strong class="continue__title">{continueProject.title}</strong>
								<span class="continue__meta">
									<span><b>{continueProject.pageCount}</b> pages</span>
									<span><b>{continueProject.estimatedRuntimeMinutes}</b> min on screen</span>
								</span>
							</span>
							<span class="continue__cta" aria-hidden="true">
								Resume <span class="continue__arrow">→</span>
							</span>
						</a>
					</section>

					<!-- The library, read as one line of numerals. No boxes: the figures
					     are large enough to be their own structure. -->
					<section class="stats motion-rise" style="--motion-index:5" aria-label="Writing overview">
						<div class="stat">
							<strong class="stat__value"><AnimatedNumber value={totals.pages} /></strong>
							<span class="stat__label">Pages written</span>
						</div>
						<div class="stat">
							<strong class="stat__value">
								<AnimatedNumber value={totals.minutes} /><small>min</small>
							</strong>
							<span class="stat__label">Screen time</span>
						</div>
						<div class="stat">
							<strong class="stat__value"><AnimatedNumber value={totals.projects} /></strong>
							<span class="stat__label">Screenplays</span>
						</div>
						<div class="stat">
							<strong class="stat__value"><AnimatedNumber value={totals.inRevision} /></strong>
							<span class="stat__label">In revision</span>
						</div>
					</section>

					{#if recent.length > 1}
						<section class="recent motion-rise" style="--motion-index:6">
							<div class="section-head">
								<p class="eyebrow">Recent</p>
								<h2 class="sr-only">Recent</h2>
								<a class="section-head__link" href={projectsRoute()}>
									All projects <span aria-hidden="true">→</span>
								</a>
							</div>
							<ul class="recent__list">
								{#each recent as project, index (project.id)}
									<li class="motion-rise-sm" style={`--motion-index:${index + 7}`}>
										<a class="recent__row" href={projectOpenRoute(project.id)}>
											<span class="recent__dot" data-status={project.status} aria-hidden="true"
											></span>
											<span class="recent__name">{project.title}</span>
											<span class="recent__pages">{project.pageCount} pp</span>
											<span class="recent__when">{relativeTime(project.updatedAt)}</span>
											<span class="recent__arrow" aria-hidden="true">→</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
				{:else}
					<section class="empty motion-rise" style="--motion-index:4">
						<div class="empty__body">
							<p class="eyebrow">Nothing written yet</p>
							<h2>Start your next screenplay.</h2>
							<p class="empty__lead">
								FADE IN on a blank page. Everything you write lives here, on this device, from the
								first slugline to the shooting draft.
							</p>
							<a class="pill pill--primary" href={newScreenplayRoute()}>
								Start writing <span aria-hidden="true">→</span>
							</a>
						</div>
						<div class="empty__art" aria-hidden="true"><WritingPageIllustration /></div>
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
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
	}

	.topline__brand {
		display: inline-flex;
		color: inherit;
	}

	.topline :global(.theme-toggle) {
		margin-left: auto;
	}

	/*
	 * The desk.
	 *
	 * The page is composed rather than stacked: a wide, off-centre column with
	 * the headline running to roughly two thirds of it and the recorded pulse
	 * floating out to the right of it. Vertical rhythm is deliberately long, so
	 * each block arrives on its own rather than as the next row of a dashboard.
	 */
	.home {
		position: relative;
		isolation: isolate;
		flex: 1;
		padding: clamp(var(--space-10), 7vw, var(--space-24))
			clamp(var(--space-5), 5vw, var(--space-16)) var(--space-24);
	}

	.home__inner {
		position: relative;
		z-index: 1;
		width: min(100%, 1180px);
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: clamp(var(--space-16), 9vw, var(--space-24));
	}

	/* Hero */

	.hero {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-10);
		align-items: start;
	}

	.hero__eyebrow {
		color: var(--color-accent-bright);
	}

	.hero__title {
		margin-top: var(--space-5);
		font-size: var(--text-display);
		line-height: 0.94;
		letter-spacing: var(--tracking-display);
		/* The headline is the composition. It runs long on purpose and is allowed
		   to break where it likes rather than being balanced into a neat block. */
		max-width: 15ch;
		text-wrap: initial;
	}

	/* The wordmark inherits the heading's size, so the hero reads as one line of
	   type rather than a logo dropped into a sentence. */
	.hero__title :global(.wordmark) {
		font-size: inherit;
		letter-spacing: -0.065em;
	}

	.hero__lead {
		max-width: 42ch;
		margin-top: var(--space-6);
		font-size: var(--text-md);
		line-height: 1.65;
		color: var(--color-text-secondary);
	}

	/* Actions: pills, not cards. The primary carries the fill; the secondary is
	   glass so it reads as the quieter of the two without a second colour. */
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin-top: var(--space-10);
	}

	.pill {
		display: inline-flex;
		align-items: center;
		gap: var(--space-3);
		height: 54px;
		padding: 0 var(--space-8);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-full);
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
		color: var(--color-text-primary);
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.015em;
		white-space: nowrap;
		box-shadow: var(--elevation-1), var(--sheen);
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.pill:hover,
	.pill:focus-visible {
		transform: translateY(-2px);
		border-color: color-mix(in srgb, var(--color-indigo-soft) 45%, var(--color-border-strong));
		background: color-mix(in srgb, var(--color-indigo-core) 16%, var(--glass-surface));
		box-shadow: var(--elevation-2), var(--sheen);
	}

	.pill:active {
		transform: translateY(0);
		transition-duration: var(--motion-duration-instant);
	}

	.pill--primary {
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		border-color: color-mix(in srgb, var(--color-indigo-soft) 42%, transparent);
		color: #fff;
		box-shadow: var(--elevation-2), var(--glow-action), var(--sheen-strong);
	}

	.pill--primary:hover,
	.pill--primary:focus-visible {
		background: linear-gradient(
			180deg,
			var(--color-accent-action-hover),
			var(--color-accent-action)
		);
		border-color: color-mix(in srgb, var(--color-indigo-soft) 68%, transparent);
		box-shadow: var(--elevation-3), var(--glow-action-hover), var(--sheen-strong);
	}

	.pill__arrow {
		transition: transform var(--motion-duration-standard) var(--motion-ease-spring);
	}

	.pill:hover .pill__arrow {
		transform: translateX(4px);
	}

	/* Floating readouts */

	/*
	 * The pulse does not sit in a card. It floats beside the headline as two
	 * loose numerals with tiny labels, which is the whole point of the treatment:
	 * a number the writer earned, set at display size, with nothing around it.
	 */
	.floaters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-8) var(--space-10);
		align-items: flex-start;
	}

	.floater {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding-left: var(--space-5);
	}

	/* A hairline of indigo standing in for the card that is not there. */
	.floater::before {
		content: '';
		position: absolute;
		left: 0;
		top: 4px;
		bottom: 4px;
		width: 2px;
		border-radius: var(--radius-full);
		background: linear-gradient(
			180deg,
			var(--color-accent),
			color-mix(in srgb, var(--color-indigo-core) 40%, transparent)
		);
	}

	.floater--pulse::before {
		box-shadow: 0 0 14px color-mix(in srgb, var(--color-accent) 55%, transparent);
	}

	.floater__label {
		font-size: 0.625rem;
		font-weight: var(--weight-bold);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.floater__value {
		display: flex;
		align-items: baseline;
		gap: 0.28em;
		font-size: var(--text-numeral-sm);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.05em;
		line-height: 1;
		color: var(--color-text-primary);
	}

	.floater--pulse .floater__value {
		color: var(--color-accent-bright);
	}

	.floater__value small {
		font-size: 0.75rem;
		font-weight: var(--weight-medium);
		letter-spacing: 0;
		color: var(--color-text-muted);
	}

	.floater__detail {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	/* Section heads */

	.section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		margin-bottom: var(--space-6);
	}

	.section-head__link {
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.02em;
		color: var(--color-text-muted);
		transition: color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.section-head__link:hover {
		color: var(--color-accent-bright);
	}

	/* Continue */

	.continue__eyebrow {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin-bottom: var(--space-6);
	}

	.continue__eyebrow span {
		font-weight: var(--weight-medium);
		letter-spacing: 0.04em;
		text-transform: none;
		color: var(--color-text-muted);
	}

	/*
	 * The one place a card is still a card, because it is the primary action on
	 * the page. It is oversized, translucent, and lit from inside its own top
	 * left corner so it reads as an object catching the room's light.
	 */
	.continue__card {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-8);
		min-height: 200px;
		padding: clamp(var(--space-8), 4vw, var(--space-12));
		border: 1px solid color-mix(in srgb, var(--color-indigo-soft) 26%, var(--color-border-subtle));
		border-radius: var(--radius-2xl);
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
		-webkit-backdrop-filter: blur(var(--glass-blur));
		box-shadow: var(--elevation-3), var(--sheen);
		color: var(--color-text-primary);
		overflow: hidden;
		isolation: isolate;
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.continue__glow {
		position: absolute;
		inset: -50% -10% auto -20%;
		z-index: -1;
		height: 220%;
		background: radial-gradient(
			52% 56% at 16% 18%,
			color-mix(in srgb, var(--color-indigo-soft) 30%, transparent),
			transparent 70%
		);
		transition: opacity var(--motion-duration-panel) var(--motion-ease-standard);
	}

	.continue__card:hover,
	.continue__card:focus-visible {
		transform: translateY(-5px);
		border-color: color-mix(in srgb, var(--color-indigo-soft) 55%, transparent);
		box-shadow: var(--elevation-4), var(--glow-accent), var(--sheen-strong);
	}

	.continue__body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-5);
		min-width: 0;
		flex: 1 1 340px;
	}

	.continue__status {
		align-self: flex-start;
	}

	/* Set as a headline, not a card title. */
	.continue__title {
		max-width: 18ch;
		overflow: hidden;
		font-size: clamp(2rem, 1.3rem + 2.6vw, 3.5rem);
		font-weight: var(--weight-semibold);
		line-height: 1.02;
		letter-spacing: -0.052em;
		text-overflow: ellipsis;
	}

	.continue__meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	.continue__meta b {
		font-weight: var(--weight-semibold);
		font-size: var(--text-md);
		color: var(--color-text-primary);
	}

	.continue__cta {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
		padding: var(--space-4) var(--space-8);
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
		box-shadow: var(--glow-action), var(--sheen-strong);
		transition:
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard),
			border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.continue__card:hover .continue__cta {
		border-color: color-mix(in srgb, var(--color-indigo-soft) 70%, transparent);
		box-shadow: var(--glow-action-hover), var(--sheen-strong);
	}

	.continue__arrow {
		transition: transform var(--motion-duration-standard) var(--motion-ease-spring);
	}

	.continue__card:hover .continue__arrow {
		transform: translateX(4px);
	}

	/* Stats */

	/*
	 * No grid lines, no cells, no surface. Four numerals set large enough that
	 * the whitespace between them is the only structure they need.
	 */
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: var(--space-10) var(--space-8);
		padding-top: var(--space-8);
		border-top: 1px solid color-mix(in srgb, var(--color-border-subtle) 80%, transparent);
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.stat__label {
		font-size: 0.625rem;
		font-weight: var(--weight-bold);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.stat__value {
		display: flex;
		align-items: baseline;
		gap: 0.16em;
		font-size: var(--text-numeral);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.055em;
		line-height: 0.92;
		color: var(--color-text-primary);
	}

	.stat__value small {
		font-size: 0.9rem;
		font-weight: var(--weight-medium);
		letter-spacing: 0;
		color: var(--color-text-muted);
	}

	/* Recent */

	/* A list, not a table in a box. One hairline per row and a lot of air. */
	.recent__list {
		display: flex;
		flex-direction: column;
	}

	.recent__row {
		display: flex;
		align-items: center;
		gap: var(--space-5);
		min-height: 76px;
		padding: var(--space-4) var(--space-4) var(--space-4) var(--space-2);
		border-top: 1px solid color-mix(in srgb, var(--color-border-subtle) 75%, transparent);
		border-radius: var(--radius-lg);
		color: inherit;
		transition:
			background-color var(--motion-duration-standard) var(--motion-ease-standard),
			padding-left var(--motion-duration-standard) var(--motion-ease-enter);
	}

	.recent__list li:last-child .recent__row {
		border-bottom: 1px solid color-mix(in srgb, var(--color-border-subtle) 75%, transparent);
	}

	.recent__row:hover {
		background: color-mix(in srgb, var(--color-indigo-core) 14%, transparent);
		padding-left: var(--space-5);
	}

	.recent__dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--color-text-muted);
	}

	.recent__dot[data-status='in-revision'] {
		background: var(--color-warning);
	}

	.recent__dot[data-status='complete'] {
		background: var(--color-success);
	}

	.recent__name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font-size: var(--text-lg);
		font-weight: var(--weight-medium);
		letter-spacing: -0.03em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.recent__pages,
	.recent__when {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.recent__arrow {
		flex: none;
		width: 1em;
		color: var(--color-accent);
		opacity: 0;
		transform: translateX(-6px);
		transition:
			opacity var(--motion-duration-fast) var(--motion-ease-standard),
			transform var(--motion-duration-standard) var(--motion-ease-spring);
	}

	.recent__row:hover .recent__arrow,
	.recent__row:focus-visible .recent__arrow {
		opacity: 1;
		transform: translateX(0);
	}

	/* Empty, loading, error */

	.empty {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-10);
		align-items: center;
	}

	.empty__body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-5);
	}

	.empty__body h2 {
		max-width: 14ch;
		font-size: clamp(2.25rem, 1.5rem + 3.4vw, 4rem);
		line-height: 1;
		letter-spacing: -0.05em;
	}

	.empty__lead {
		max-width: 44ch;
		font-size: var(--text-md);
		line-height: 1.65;
		color: var(--color-text-secondary);
	}

	.empty__body .pill {
		margin-top: var(--space-3);
	}

	.empty__art {
		justify-self: center;
	}

	.skeleton {
		display: grid;
		gap: var(--space-4);
	}

	.skeleton__bar {
		display: block;
		height: 58px;
		border-radius: var(--radius-lg);
		background: linear-gradient(
			100deg,
			var(--color-surface-1) 20%,
			var(--color-surface-3) 42%,
			var(--color-surface-1) 64%
		);
		background-size: 220% 100%;
		animation: cadence-shimmer 1.5s var(--motion-ease-standard) infinite;
	}

	.skeleton__bar--wide {
		width: 42%;
		height: 22px;
	}

	.skeleton__bar--tall {
		height: 180px;
		border-radius: var(--radius-2xl);
	}

	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-5) var(--space-6);
		border: 1px solid color-mix(in srgb, var(--color-danger) 50%, transparent);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--color-danger) 8%, transparent);
		color: var(--color-danger);
		font-size: var(--text-sm);
	}

	.notice button {
		font-weight: var(--weight-semibold);
		color: inherit;
	}

	/* The asymmetry only exists once there is room for it. Below this the page
	   stacks, which is the honest layout for a phone. */
	@media (min-width: 900px) {
		.hero {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: var(--space-16);
		}

		.floaters {
			flex-direction: column;
			gap: var(--space-8);
			padding-top: var(--space-12);
		}

		.empty {
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
		}
	}

	@media (min-width: 1024px) {
		.topline {
			display: none;
		}
	}

	@media (max-width: 680px) {
		.continue__card {
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-6);
		}

		.continue__cta {
			margin-left: 0;
		}

		.recent__pages {
			display: none;
		}

		.pill {
			height: 50px;
			padding: 0 var(--space-6);
		}
	}
</style>
