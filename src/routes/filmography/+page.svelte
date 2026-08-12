<!--
	RECONSTRUCTED FROM RECOVERY ARTIFACT
	Original source comments/formatting may be unavailable.

	Markup, state, copy and handlers are verbatim from the SSR region in
	entries/pages/filmography/_page.svelte.js. The style block is recovered from
	4.CttP2PJ2.css by its svelte-1vwwp3n scope hash.

	`onMount(load)` is restored rather than recovered: SSR does not run effects, so
	the call that moves this page out of its loading state left no trace in the
	bundle. It follows the pattern every other data-backed route in the tree uses.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import FilmographyCard from '$lib/components/journey/FilmographyCard.svelte';
	import {
		FILMOGRAPHY_KINDS,
		FILMOGRAPHY_KIND_LABELS,
		manualFilmographyInputSchema,
		type FilmographyEntry,
		type FilmographyKind
	} from '$lib/craft/filmography';
	import { filmographyRepo } from '$lib/db';
	import { projectOpenRoute } from '$lib/navigation/routes';
	import { logInternalError, storageFailureMessage } from '$lib/util/logging';

	type LoadState = 'loading' | 'ready' | 'error';

	let entries = $state<FilmographyEntry[]>([]);
	let status = $state<LoadState>('loading');
	let errorMessage = $state('');

	let addOpen = $state(false);
	let manualTitle = $state('');
	let manualYear = $state('');
	let manualKind = $state<FilmographyKind>('screenplay');
	let formError = $state('');

	async function load(): Promise<void> {
		status = 'loading';
		try {
			entries = await filmographyRepo.listFilmography();
			status = 'ready';
		} catch (error) {
			logInternalError('filmography', error);
			errorMessage = storageFailureMessage(error, 'Your filmography could not be opened.');
			status = 'error';
		}
	}

	function closeAdd(): void {
		addOpen = false;
		manualTitle = '';
		manualYear = '';
		manualKind = 'screenplay';
		formError = '';
	}

	async function submitManual(): Promise<void> {
		const trimmedYear = manualYear.trim();
		const parsed = manualFilmographyInputSchema.safeParse({
			title: manualTitle,
			year: trimmedYear.length === 0 ? null : Number(trimmedYear),
			kind: manualKind
		});
		if (!parsed.success) {
			formError = parsed.error.issues[0]?.message ?? 'Check the details and try again.';
			return;
		}
		try {
			await filmographyRepo.addManualEntry(parsed.data);
			closeAdd();
			await load();
		} catch (error) {
			logInternalError('filmography', error);
			formError = storageFailureMessage(error, 'That entry could not be saved.');
		}
	}

	onMount(load);
</script>

<svelte:head>
	<title>Filmography · Cadence</title>
</svelte:head>

<AppShell>
	{#snippet sidebar({ close })}
		<Sidebar onNavigate={close} />
	{/snippet}
	{#snippet children({ openMenu })}
		<Topbar title="Filmography" onMenu={openMenu} />
		<div class="filmography">
			<header class="filmography__head">
				<div>
					<h1 class="filmography__title">Filmography</h1>
					<p class="filmography__lede">Work you have finished, in Cadence and before it.</p>
				</div>
				<Button variant="secondary" onclick={() => (addOpen = true)}>Add earlier work</Button>
			</header>

			{#if status === 'loading'}
				<p class="filmography__note">Opening your filmography.</p>
			{:else if status === 'error'}
				<p class="filmography__note filmography__note--error">{errorMessage}</p>
			{:else if entries.length === 0}
				<p class="filmography__note">
					Nothing here yet. A screenplay joins this shelf when you mark it complete, and work you
					wrote elsewhere can be added by hand.
				</p>
			{:else}
				<ul class="filmography__grid">
					{#each entries as entry (entry.id)}
						<li>
							<FilmographyCard
								{entry}
								href={entry.projectId ? projectOpenRoute(entry.projectId) : null}
							/>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/snippet}
</AppShell>

{#if addOpen}
	<Dialog
		title="Add earlier work"
		description="For screenplays written before Cadence, or elsewhere."
		onclose={closeAdd}
	>
		<div class="manual">
			<Input label="Title" maxlength={160} data-dialog-initial-focus bind:value={manualTitle} />
			<Input label="Year" inputmode="numeric" placeholder="2019" bind:value={manualYear} />
			<fieldset class="manual__kinds">
				<legend class="manual__legend">Type</legend>
				<div class="manual__options">
					{#each FILMOGRAPHY_KINDS as kind (kind)}
						<label class="manual__option">
							<input type="radio" name="filmography-kind" value={kind} bind:group={manualKind} />
							<span>{FILMOGRAPHY_KIND_LABELS[kind]}</span>
						</label>
					{/each}
				</div>
			</fieldset>
			{#if formError}
				<p class="manual__error" role="alert">{formError}</p>
			{/if}
		</div>
		{#snippet footer()}
			<Button variant="ghost" onclick={closeAdd}>Cancel</Button>
			<Button variant="primary" onclick={submitManual}>Add</Button>
		{/snippet}
	</Dialog>
{/if}

<style>
	.filmography {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		width: 100%;
		max-width: 1180px;
		margin: 0 auto;
		padding: var(--space-8) var(--space-6) var(--space-16);
	}

	.filmography__head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
	}

	.filmography__title {
		font-size: var(--text-2xl);
		font-weight: var(--weight-bold);
		letter-spacing: -0.03em;
	}

	.filmography__lede {
		margin-top: var(--space-1);
		font-size: var(--text-base);
		color: var(--color-text-secondary);
		text-wrap: pretty;
	}

	.filmography__note {
		max-width: 58ch;
		font-size: var(--text-base);
		color: var(--color-text-muted);
		text-wrap: pretty;
	}

	.filmography__note--error {
		color: var(--color-danger);
	}

	.filmography__grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: var(--space-4);
	}

	.manual {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.manual__legend {
		font-size: var(--text-2xs);
		font-weight: var(--weight-semibold);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
	}

	.manual__options {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin-top: var(--space-2);
	}

	.manual__option {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.manual__error {
		font-size: var(--text-sm);
		color: var(--color-danger);
	}
</style>
