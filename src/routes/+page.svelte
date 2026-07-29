<script lang="ts">
	import { onMount } from 'svelte';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Wordmark from '$lib/components/brand/Wordmark.svelte';
	import AmbientField from '$lib/components/motion/AmbientField.svelte';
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
			<AmbientField />

			<div class="home__inner">
				<header class="hero motion-rise" style="--motion-index:0">
					<p class="eyebrow hero__eyebrow">{greeting}</p>
					<h1 class="hero__title">
						<span class="sr-only">Home</span>
						<span aria-hidden="true">Your desk at <Wordmark size="xl" gradient decorative /></span>
					</h1>
					<p class="hero__lead">
						Everything you write stays on this device. Pick up where you left off, or start
						something new.
					</p>
				</header>

				<nav class="actions motion-rise" style="--motion-index:1" aria-label="Home actions">
					<a class="action action--primary" href={newScreenplayRoute()} aria-label="New Screenplay">
						<span class="action__icon"><Icon name="script" size={20} /></span>
						<span class="action__body">
							<strong>New screenplay</strong>
							<small>Start from a blank page</small>
						</span>
						<span class="action__chevron" aria-hidden="true">→</span>
					</a>
					<a class="action" href={projectsRoute()} aria-label="Open Projects">
						<span class="action__icon"><Icon name="projects" size={20} /></span>
						<span class="action__body">
							<strong>Open library</strong>
							<small>Browse every project</small>
						</span>
						<span class="action__chevron" aria-hidden="true">→</span>
					</a>
				</nav>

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
					<section class="continue motion-rise" style="--motion-index:2">
						<div class="section-head">
							<h2>Continue writing</h2>
							<span>{relativeTime(continueProject.updatedAt)}</span>
						</div>
						<a
							class="continue__card"
							href={projectOpenRoute(continueProject.id)}
							aria-label={`Continue ${continueProject.title}`}
						>
							<span class="continue__glow" aria-hidden="true"></span>
							<span class="continue__body">
								<span class="continue__status">{statusMeta[continueProject.status].label}</span>
								<strong class="continue__title">{continueProject.title}</strong>
								<span class="continue__meta">
									{continueProject.pageCount} pages · {continueProject.estimatedRuntimeMinutes} min
								</span>
							</span>
							<span class="continue__cta" aria-hidden="true">
								Resume <span class="continue__arrow">→</span>
							</span>
						</a>
					</section>

					<section class="stats motion-rise" style="--motion-index:3" aria-label="Writing overview">
						{#if hasPulse}
							<!-- Recorded sessions only: a desk that has not written shows no pulse. -->
							<div class="stat stat--pulse">
								<span class="stat__label">Today</span>
								<strong class="stat__value">
									<AnimatedNumber value={pulse.wordsToday} />
									<small>words</small>
								</strong>
								{#if activeMinutesToday > 0}
									<span class="stat__detail">{activeMinutesToday}m writing</span>
								{/if}
							</div>
							{#if pulse.streakDays > 0}
								<div class="stat stat--pulse">
									<span class="stat__label">Streak</span>
									<strong class="stat__value">
										<AnimatedNumber value={pulse.streakDays} />
										<small>{pulse.streakDays === 1 ? 'day' : 'days'}</small>
									</strong>
									<span class="stat__detail">of consecutive writing</span>
								</div>
							{/if}
						{/if}
						<div class="stat">
							<span class="stat__label">Projects</span>
							<strong class="stat__value"><AnimatedNumber value={totals.projects} /></strong>
						</div>
						<div class="stat">
							<span class="stat__label">Pages written</span>
							<strong class="stat__value"><AnimatedNumber value={totals.pages} /></strong>
						</div>
						<div class="stat">
							<span class="stat__label">Screen time</span>
							<strong class="stat__value">
								<AnimatedNumber value={totals.minutes} /><small>min</small>
							</strong>
						</div>
						<div class="stat">
							<span class="stat__label">In revision</span>
							<strong class="stat__value"><AnimatedNumber value={totals.inRevision} /></strong>
						</div>
					</section>

					{#if recent.length > 1}
						<section class="recent motion-rise" style="--motion-index:4">
							<div class="section-head">
								<h2>Recent</h2>
								<a class="section-head__link" href={projectsRoute()}>All projects →</a>
							</div>
							<ul class="recent__list">
								{#each recent as project, index (project.id)}
									<li class="motion-rise-sm" style={`--motion-index:${index + 5}`}>
										<a class="recent__row" href={projectOpenRoute(project.id)}>
											<span class="recent__dot" data-status={project.status} aria-hidden="true"
											></span>
											<span class="recent__name">{project.title}</span>
											<span class="recent__pages">{project.pageCount} pp</span>
											<span class="recent__when">{relativeTime(project.updatedAt)}</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
				{:else}
					<section class="empty motion-rise" style="--motion-index:2">
						<WritingPageIllustration />
						<div class="empty__body">
							<h2>Start your next screenplay.</h2>
							<p>
								FADE IN on a blank page. Everything you write lives here, on this device, from the
								first slugline to the shooting draft.
							</p>
						</div>
						<a class="empty__action" href={newScreenplayRoute()}>
							Start writing <span aria-hidden="true">→</span>
						</a>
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
		border-bottom: 1px solid var(--color-border-subtle);
		background: var(--glass-surface);
		backdrop-filter: blur(var(--glass-blur));
	}

	.topline__brand {
		display: inline-flex;
		color: inherit;
	}

	.topline :global(.theme-toggle) {
		margin-left: auto;
	}

	.home {
		position: relative;
		isolation: isolate;
		flex: 1;
		padding: clamp(var(--space-8), 6vw, var(--space-20)) clamp(var(--space-5), 5vw, var(--space-12))
			var(--space-24);
	}

	.home__inner {
		position: relative;
		z-index: 1;
		width: min(100%, 980px);
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: clamp(var(--space-8), 4vw, var(--space-12));
	}

	/* Hero */

	.hero__eyebrow {
		color: var(--color-accent-bright);
	}

	.hero__title {
		margin-top: var(--space-3);
		font-size: var(--text-display);
		line-height: 1.02;
		letter-spacing: -0.055em;
	}

	/* The wordmark inherits the heading's size, so the hero reads as one line of
	   type rather than a logo dropped into a sentence. */
	.hero__title :global(.wordmark) {
		font-size: inherit;
		letter-spacing: -0.06em;
	}

	.hero__lead {
		max-width: 46ch;
		margin-top: var(--space-4);
		font-size: var(--text-md);
		line-height: 1.6;
	}

	/* Quick actions */

	.actions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: var(--space-4);
	}

	.action {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 88px;
		padding: var(--space-4) var(--space-5);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-xl);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-1), var(--sheen);
		color: var(--color-text-primary);
		overflow: hidden;
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			box-shadow var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.action:hover,
	.action:focus-visible {
		transform: translateY(-4px);
		border-color: color-mix(in srgb, var(--color-accent) 48%, var(--color-border-default));
		box-shadow: var(--elevation-3), var(--sheen-strong);
	}

	.action:active {
		transform: translateY(-1px);
		transition-duration: var(--motion-duration-instant);
	}

	.action--primary {
		border-color: color-mix(in srgb, var(--color-accent) 42%, var(--color-border-default));
		background:
			radial-gradient(
				120% 140% at 0% 0%,
				color-mix(in srgb, var(--color-accent) 16%, transparent),
				transparent 58%
			),
			var(--color-surface-1);
	}

	.action__icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 46px;
		height: 46px;
		border-radius: var(--radius-md);
		background: var(--color-surface-3);
		color: var(--color-text-secondary);
		transition:
			background-color var(--motion-duration-standard) var(--motion-ease-standard),
			color var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.action--primary .action__icon {
		background: color-mix(in srgb, var(--color-accent) 24%, transparent);
		color: var(--color-accent-bright);
	}

	.action:hover .action__icon {
		background: color-mix(in srgb, var(--color-accent) 26%, transparent);
		color: var(--color-accent-bright);
	}

	.action__body {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}

	.action__body strong {
		font-size: var(--text-md);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.025em;
	}

	.action__body small {
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	.action__chevron {
		margin-left: auto;
		font-size: 1.15rem;
		color: var(--color-text-muted);
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-spring),
			color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.action:hover .action__chevron {
		transform: translateX(5px);
		color: var(--color-accent-bright);
	}

	/* Section heads */

	.section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		margin-bottom: var(--space-4);
	}

	.section-head h2 {
		font-size: var(--text-lg);
		letter-spacing: -0.035em;
	}

	.section-head span,
	.section-head__link {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.section-head__link {
		font-weight: var(--weight-semibold);
		transition: color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.section-head__link:hover {
		color: var(--color-accent-bright);
	}

	/* Continue */

	.continue__card {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-5);
		min-height: 132px;
		padding: var(--space-6);
		border: 1px solid color-mix(in srgb, var(--color-accent) 38%, var(--color-border-default));
		border-radius: var(--radius-2xl);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-2), var(--sheen);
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
		inset: -40% -10% auto -10%;
		z-index: -1;
		height: 180%;
		background: radial-gradient(
			60% 60% at 18% 20%,
			color-mix(in srgb, var(--color-accent) 26%, transparent),
			transparent 70%
		);
	}

	.continue__card:hover,
	.continue__card:focus-visible {
		transform: translateY(-4px);
		border-color: var(--color-accent);
		box-shadow: var(--elevation-4), var(--glow-accent), var(--sheen-strong);
	}

	.continue__body {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}

	.continue__status {
		font-size: 0.6875rem;
		font-weight: var(--weight-bold);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-accent-bright);
	}

	.continue__title {
		overflow: hidden;
		font-size: clamp(1.4rem, 1.1rem + 1.2vw, 2rem);
		font-weight: var(--weight-semibold);
		letter-spacing: -0.045em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.continue__meta {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.continue__cta {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
		padding: var(--space-3) var(--space-5);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		white-space: nowrap;
		box-shadow: var(--sheen-strong);
		transition: background-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.continue__card:hover .continue__cta {
		background: var(--color-accent-action-hover);
	}

	.continue__arrow {
		transition: transform var(--motion-duration-standard) var(--motion-ease-spring);
	}

	.continue__card:hover .continue__arrow {
		transform: translateX(4px);
	}

	/* Stats */

	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 1px;
		overflow: hidden;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-xl);
		background: var(--color-border-subtle);
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-5);
		background: var(--color-surface-1);
		transition: background-color var(--motion-duration-standard) var(--motion-ease-standard);
	}

	.stat:hover {
		background: var(--color-surface-2);
	}

	/* Today and streak carry the writer's own effort, so they carry the accent. */
	.stat--pulse {
		background:
			radial-gradient(
				130% 120% at 0% 0%,
				color-mix(in srgb, var(--color-accent) 13%, transparent),
				transparent 62%
			),
			var(--color-surface-1);
	}

	.stat--pulse .stat__label {
		color: var(--color-accent-bright);
		font-weight: var(--weight-semibold);
	}

	.stat__detail {
		font-size: 0.6875rem;
		color: var(--color-text-muted);
	}

	.stat__label {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.stat__value {
		display: flex;
		align-items: baseline;
		gap: 4px;
		font-size: 1.75rem;
		font-weight: var(--weight-semibold);
		letter-spacing: -0.05em;
		line-height: 1;
	}

	.stat__value small {
		font-size: 0.8125rem;
		font-weight: var(--weight-medium);
		color: var(--color-text-muted);
	}

	/* Recent */

	.recent__list {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-xl);
		background: var(--color-surface-1);
	}

	.recent__list li + li .recent__row {
		border-top: 1px solid var(--color-border-subtle);
	}

	.recent__row {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 58px;
		padding: var(--space-3) var(--space-5);
		color: inherit;
		transition:
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			padding-left var(--motion-duration-standard) var(--motion-ease-enter);
	}

	.recent__row:hover {
		background: var(--color-surface-2);
		padding-left: calc(var(--space-5) + 6px);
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
		font-size: var(--text-base);
		font-weight: var(--weight-medium);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.recent__pages,
	.recent__when {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	/* Empty, loading, error */

	.empty {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-6) var(--space-8);
		padding: var(--space-8) var(--space-8);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-2xl);
		background: var(--color-surface-1);
		box-shadow: var(--elevation-1), var(--sheen);
		overflow: hidden;
	}

	.empty__body h2 {
		font-size: var(--text-xl);
		letter-spacing: -0.04em;
	}

	.empty__body p {
		max-width: 44ch;
		margin-top: var(--space-3);
		font-size: var(--text-base);
		line-height: 1.65;
		color: var(--color-text-secondary);
	}

	.empty__action {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
		padding: var(--space-3) var(--space-5);
		border-radius: var(--radius-full);
		background: var(--color-accent-action);
		color: #fff;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		white-space: nowrap;
		transition:
			background-color var(--motion-duration-fast) var(--motion-ease-standard),
			transform var(--motion-duration-fast) var(--motion-ease-spring);
	}

	.empty__action:hover {
		background: var(--color-accent-action-hover);
		transform: translateY(-2px);
	}

	.skeleton {
		display: grid;
		gap: var(--space-3);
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
		height: 128px;
	}

	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-5);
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

	@media (min-width: 1024px) {
		.topline {
			display: none;
		}
	}

	@media (max-width: 680px) {
		.continue__card {
			flex-direction: column;
			align-items: flex-start;
		}

		.continue__cta {
			margin-left: 0;
		}

		.empty {
			flex-direction: column;
			align-items: flex-start;
		}

		.empty__action {
			margin-left: 0;
		}

		.recent__pages {
			display: none;
		}
	}
</style>
