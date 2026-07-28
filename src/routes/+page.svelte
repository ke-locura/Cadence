<script lang="ts">
	import { onMount } from 'svelte';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import RecentProjects from '$lib/components/dashboard/RecentProjects.svelte';
	import CadenceLogo from '$lib/components/brand/CadenceLogo.svelte';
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
	import { recentProjects, sortByRecency, projectProgressLabel } from '$lib/project/library';
	import { statusMeta, type Project } from '$lib/project/types';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	type LoadState = 'loading' | 'ready' | 'error';

	let loadState = $state<LoadState>('loading');
	let loadError = $state('');
	let projects = $state<Project[]>([]);
	let recentProject = $state<Project | null>(null);

	async function loadHome(): Promise<void> {
		loadState = 'loading';
		loadError = '';
		try {
			projects = sortByRecency(
				(await listStoredProjects()).filter((project) => project.projectType === 'screenplay')
			);
			recentProject = projects[0] ?? null;
			loadState = 'ready';
		} catch (error) {
			logInternalError('dashboard-load', error);
			loadError = storageFailureMessage(error, 'Your recent projects could not be loaded.');
			loadState = 'error';
		}
	}

	onMount(loadHome);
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
		<header class="homebar">
			<IconButton label="Open navigation" onclick={openMenu}>
				<Icon name="menu" size={20} />
			</IconButton>
			<a class="homebar__brand" href={homeRoute()} aria-label="Cadence home">
				<CadenceLogo size="compact" decorative />
			</a>
			<span class="homebar__title">Home</span>
			<ThemeToggle />
		</header>

		<main class="home">
			<div class="home__content">
				<header class="home__hero">
					<div>
						<p class="home__eyebrow">Your writing desk</p>
						<h1 class="home__title">
							<span class="sr-only">Home</span><span aria-hidden="true">Welcome back.</span>
						</h1>
						<p class="home__lead">Pick up a story or make room for a new one.</p>
					</div>
					<div class="home__hero-mark"><CadenceLogo size="compact" decorative /></div>
				</header>

				<nav class="home__quick-actions" aria-label="Home actions">
					<a
						class="home-action home-action--primary"
						href={newScreenplayRoute()}
						aria-label="New Screenplay"
					>
						<Icon name="script" size={18} />
						<span>New screenplay</span>
					</a>
					<a class="home-action" href={projectsRoute()} aria-label="Open Projects">
						<Icon name="projects" size={18} />
						<span>Open library</span>
					</a>
				</nav>

				{#if loadState === 'loading'}
					<div class="home__loading" role="status" aria-label="Loading your recent work">
						<span class="home__loading-label"></span>
						<span></span>
						<span></span>
					</div>
				{:else if loadState === 'error'}
					<div class="home__error" role="alert">
						<span>{loadError}</span>
						<button type="button" onclick={loadHome}>Retry</button>
					</div>
				{:else if recentProject}
					<section class="home__continue" aria-labelledby="continue-heading">
						<div class="section-heading">
							<div>
								<p class="section-heading__eyebrow">Continue writing</p>
								<h2 id="continue-heading">Your latest draft</h2>
							</div>
							<span class="section-heading__meta">
								{recentProject.lastOpenedAt ? 'Recently opened' : 'Recently edited'}
							</span>
						</div>
						<a
							class="continue-card"
							href={projectOpenRoute(recentProject.id)}
							aria-label={`Continue ${recentProject.title}`}
						>
							<span class="continue-card__mark"><Icon name="recent" size={22} /></span>
							<span class="continue-card__body">
								<span class="continue-card__type">{recentProject.format.replace('_', ' ')}</span>
								<strong>{recentProject.title}</strong>
								<span>
									{projectProgressLabel(recentProject)} · {statusMeta[recentProject.status].label}
								</span>
							</span>
							<span class="continue-card__arrow" aria-hidden="true">→</span>
						</a>
					</section>

					<div class="home__overview" aria-label="Writing overview">
						<div class="overview-stat"><span>Projects</span><strong>{projects.length}</strong></div>
						<div class="overview-stat">
							<span>Pages written</span>
							<strong>{projects.reduce((total, project) => total + project.pageCount, 0)}</strong>
						</div>
						<div class="overview-stat">
							<span>In revision</span>
							<strong
								>{projects.filter((project) => project.status === 'in-revision').length}</strong
							>
						</div>
					</div>

					<RecentProjects
						projects={recentProjects(projects)}
						href={(project) => projectOpenRoute(project.id)}
					/>
				{:else}
					<section class="home__empty" aria-labelledby="empty-heading">
						<div class="home__empty-mark"><Icon name="script" size={22} /></div>
						<div>
							<h2 id="empty-heading">Your desk is clear.</h2>
							<p>Start a screenplay and it will stay here, saved locally on this device.</p>
						</div>
						<a class="home__empty-action" href={newScreenplayRoute()}
							>Start writing <span aria-hidden="true">→</span></a
						>
					</section>
				{/if}
			</div>
		</main>
	{/snippet}
</AppShell>

<style>
	.homebar {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 64px;
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
		background: var(--color-background);
	}

	.homebar__brand {
		display: inline-flex;
	}

	.homebar__title {
		font-size: 1rem;
		font-weight: 600;
	}

	.homebar :global(.theme-toggle) {
		margin-left: auto;
	}

	.home {
		flex: 1;
		padding: clamp(var(--space-6), 6vw, var(--space-12)) clamp(var(--space-5), 5vw, var(--space-12))
			var(--space-16);
	}

	.home__content {
		width: min(100%, 900px);
		display: flex;
		flex-direction: column;
		gap: clamp(var(--space-6), 4vw, var(--space-10));
		margin: 0 auto;
	}

	.home__hero {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-6);
		padding-bottom: var(--space-6);
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.home__eyebrow,
	.section-heading__eyebrow {
		margin-bottom: 6px;
		font-size: 0.68rem;
		font-weight: 650;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-accent-bright);
	}

	.home__title {
		font-size: clamp(2.2rem, 5vw, 3.5rem);
		font-weight: 620;
		letter-spacing: -0.06em;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	.home__lead {
		margin-top: var(--space-2);
		font-size: 0.95rem;
		color: var(--color-text-secondary);
	}

	.home__hero-mark {
		display: grid;
		place-items: center;
		width: 52px;
		height: 52px;
		border: 1px solid var(--color-border-default);
		border-radius: 16px;
		background: var(--color-surface-2);
		box-shadow: var(--shadow-card);
	}

	.home__quick-actions {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 240px));
		gap: var(--space-3);
	}

	.home-action {
		display: inline-flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 52px;
		padding: 0 var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-1);
		color: var(--color-text-primary);
		font-size: 0.84rem;
		font-weight: 600;
		transition:
			transform var(--motion-duration-fast) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard),
			background-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.home-action:hover {
		transform: translateY(-2px);
		border-color: var(--color-border-strong);
		background: var(--color-surface-2);
	}

	.home-action--primary {
		border-color: color-mix(in srgb, var(--color-accent) 60%, var(--color-border-default));
		background: color-mix(in srgb, var(--color-accent) 13%, var(--color-surface-1));
		color: var(--color-accent-bright);
	}

	.home__continue {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.section-heading {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
	}

	.section-heading h2 {
		font-size: 1.25rem;
		letter-spacing: -0.035em;
	}

	.section-heading__eyebrow {
		margin-bottom: 4px;
		color: var(--color-text-muted);
	}

	.section-heading__meta {
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.continue-card {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 116px;
		padding: var(--space-5);
		border: 1px solid color-mix(in srgb, var(--color-accent) 42%, var(--color-border-default));
		border-radius: var(--radius-xl);
		background: linear-gradient(
			115deg,
			color-mix(in srgb, var(--color-accent) 17%, var(--color-surface-1)),
			var(--color-surface-1)
		);
		box-shadow: var(--shadow-card);
		transition:
			transform var(--motion-duration-standard) var(--motion-ease-enter),
			border-color var(--motion-duration-fast) var(--motion-ease-standard);
	}

	.continue-card:hover {
		transform: translateY(-3px);
		border-color: var(--color-accent);
	}

	.continue-card__mark {
		display: grid;
		place-items: center;
		width: 46px;
		height: 46px;
		border-radius: 13px;
		background: color-mix(in srgb, var(--color-accent) 28%, transparent);
		color: var(--color-accent-bright);
	}

	.continue-card__body {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		gap: 4px;
	}

	.continue-card__body strong {
		overflow: hidden;
		font-size: 1.15rem;
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.continue-card__body > span:last-child {
		font-size: 0.78rem;
		color: var(--color-text-secondary);
	}

	.continue-card__type {
		font-size: 0.66rem;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-accent-bright);
	}

	.continue-card__arrow {
		font-size: 1.4rem;
		color: var(--color-accent-bright);
		transition: transform var(--motion-duration-fast) var(--motion-ease-enter);
	}

	.continue-card:hover .continue-card__arrow {
		transform: translateX(4px);
	}

	.home__overview {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1px;
		overflow: hidden;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-lg);
		background: var(--color-border-subtle);
	}

	.overview-stat {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: var(--space-4) var(--space-5);
		background: var(--color-surface-1);
	}

	.overview-stat span {
		font-size: 0.7rem;
		color: var(--color-text-muted);
	}

	.overview-stat strong {
		font-size: 1.35rem;
		font-weight: 600;
		letter-spacing: -0.04em;
	}

	.home__loading {
		display: grid;
		gap: var(--space-3);
	}

	.home__loading span {
		display: block;
		height: 56px;
		border-radius: var(--radius-lg);
		background: linear-gradient(
			100deg,
			var(--color-surface-1),
			var(--color-surface-2),
			var(--color-surface-1)
		);
		background-size: 200% 100%;
		animation: home-loading 1.3s var(--motion-ease-standard) infinite;
	}

	.home__loading-label {
		width: 38%;
		height: 20px !important;
	}

	@keyframes home-loading {
		to {
			background-position: -200% 0;
		}
	}

	.home__empty {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-6);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-xl);
		background: var(--color-surface-1);
	}

	.home__empty-mark {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		background: var(--color-surface-2);
		color: var(--color-accent-bright);
	}

	.home__empty h2 {
		font-size: 1rem;
	}

	.home__empty p {
		margin-top: 3px;
		font-size: 0.82rem;
	}

	.home__empty-action {
		margin-left: auto;
		color: var(--color-accent-bright);
		font-size: 0.82rem;
		font-weight: 650;
		white-space: nowrap;
	}

	.home__error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid color-mix(in srgb, var(--color-danger) 55%, transparent);
		border-radius: var(--radius-lg);
		color: var(--color-danger);
		font-size: 0.875rem;
	}

	.home__error button {
		font-weight: 650;
	}

	@media (min-width: 1024px) {
		.homebar {
			display: none;
		}
	}

	@media (max-width: 680px) {
		.home__hero {
			align-items: flex-start;
		}
		.home__hero-mark {
			display: none;
		}
		.home__quick-actions {
			grid-template-columns: 1fr;
		}
		.home__overview {
			grid-template-columns: 1fr;
		}
		.overview-stat {
			padding-block: var(--space-3);
		}
		.home__empty {
			align-items: flex-start;
			flex-wrap: wrap;
		}
		.home__empty-action {
			margin-left: 60px;
		}
	}
</style>
