<script lang="ts">
	import { untrack } from 'svelte';
	import Dialog from '$lib/components/ui/Dialog.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { createProjectWithDocument } from '$lib/stores/project-store';
	import {
		createProjectInputSchema,
		PROJECT_AUTHOR_MAX_LENGTH,
		PROJECT_TITLE_MAX_LENGTH,
		WRITING_MODES,
		WRITING_MODE_META,
		type Project,
		type ProjectFormat,
		type WritingMode
	} from '$lib/project/types';

	interface Props {
		onclose: () => void;
		oncreate: (project: Project) => void;
		onhome?: () => void | Promise<void>;
		/** Preselect a writing method, e.g. when opened from a specific entry point. */
		initialWritingMode?: WritingMode;
		/**
		 * The template to build from, when the writer already chose one.
		 *
		 * Home offers the templates by name, so arriving here from "Feature Film"
		 * must actually produce a feature. Defaults to a blank screenplay, which is
		 * what this dialog has always created.
		 */
		initialFormat?: ProjectFormat;
	}

	let {
		onclose,
		oncreate,
		onhome,
		initialWritingMode = 'bound',
		initialFormat = 'blank'
	}: Props = $props();

	let title = $state('');
	let author = $state('');
	let writingMode = $state<WritingMode>(untrack(() => initialWritingMode));
	let creating = $state(false);
	let error = $state<string | null>(null);
	let titleError = $state<string | null>(null);
	let authorError = $state<string | null>(null);

	async function create(): Promise<void> {
		if (creating) return;
		// Both writing methods start from the same canonical screenplay; only the
		// view that opens first differs. The template decides what is on the page.
		const input = createProjectInputSchema.safeParse({
			title,
			author,
			format: initialFormat,
			writingMode
		});
		if (!input.success) {
			titleError = input.error.issues.find((issue) => issue.path[0] === 'title')?.message ?? null;
			authorError = input.error.issues.find((issue) => issue.path[0] === 'author')?.message ?? null;
			return;
		}
		creating = true;
		error = null;
		titleError = null;
		authorError = null;
		try {
			const project = await createProjectWithDocument(input.data);
			oncreate(project);
		} catch {
			error = "Cadence couldn't create this project. Your entered details have been kept.";
			creating = false;
		}
	}

	function submit(event: SubmitEvent): void {
		event.preventDefault();
		void create();
	}
</script>

<Dialog
	title="New screenplay"
	description="Name your screenplay and choose how you'd like to write it."
	{onclose}
	onhome={creating ? undefined : onhome}
	dismissible={!creating}
>
	<form id="create-project-form" class="create" onsubmit={submit}>
		<label class="create__field">
			<span>Title</span>
			<input
				type="text"
				placeholder="Untitled Screenplay"
				data-dialog-initial-focus
				maxlength={PROJECT_TITLE_MAX_LENGTH}
				aria-invalid={titleError ? 'true' : undefined}
				aria-describedby={titleError ? 'project-title-error' : undefined}
				value={title}
				oninput={(event) => {
					title = event.currentTarget.value;
					titleError = null;
				}}
			/>
			{#if titleError}<span id="project-title-error" class="create__field-error">{titleError}</span
				>{/if}
		</label>

		<label class="create__field">
			<span>Author <span class="create__optional">(optional)</span></span>
			<input
				type="text"
				placeholder="Writer name"
				autocomplete="name"
				maxlength={PROJECT_AUTHOR_MAX_LENGTH}
				aria-invalid={authorError ? 'true' : undefined}
				aria-describedby={authorError ? 'project-author-error' : undefined}
				value={author}
				oninput={(event) => {
					author = event.currentTarget.value;
					authorError = null;
				}}
			/>
			{#if authorError}<span id="project-author-error" class="create__field-error"
					>{authorError}</span
				>{/if}
		</label>

		<fieldset class="create__templates">
			<legend>Writing method</legend>
			<div class="create__grid">
				{#each WRITING_MODES as mode (mode)}
					<label class="create__template" class:is-selected={writingMode === mode}>
						<input
							type="radio"
							name="writing-method"
							value={mode}
							checked={writingMode === mode}
							onchange={() => (writingMode = mode)}
						/>
						<span class="create__template-body">
							<span class="create__template-name">
								{WRITING_MODE_META[mode].label}
							</span>
							<span class="create__template-desc">{WRITING_MODE_META[mode].description}</span>
						</span>
					</label>
				{/each}
			</div>
		</fieldset>

		{#if error}<p class="create__error" role="alert">{error}</p>{/if}
	</form>

	{#snippet footer()}
		<Button variant="secondary" onclick={onclose} disabled={creating}>Cancel</Button>
		<Button type="submit" form="create-project-form" disabled={creating}>
			{creating ? 'Creating' : 'Create project'}
		</Button>
	{/snippet}
</Dialog>

<style>
	.create {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.create__field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.create__field > span {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-secondary);
	}

	.create__field .create__optional {
		font-weight: 400;
		color: var(--color-text-muted);
	}

	.create__field input {
		height: 40px;
		padding: 0 var(--space-3);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		color: var(--color-text-primary);
		font-size: 0.875rem;
	}

	.create__field input:focus-visible {
		border-color: var(--color-accent);
	}

	.create__field input[aria-invalid='true'] {
		border-color: var(--color-danger);
	}

	.create__field-error {
		font-size: 0.75rem;
		color: var(--color-danger);
	}

	.create__templates {
		border: 0;
		padding: 0;
		margin: 0;
	}

	.create__templates legend {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-secondary);
		margin-bottom: var(--space-2);
		padding: 0;
	}

	.create__grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-2);
	}

	@media (min-width: 460px) {
		.create__grid {
			grid-template-columns: 1fr 1fr;
		}
	}

	.create__template {
		display: flex;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		cursor: pointer;
		background: var(--color-surface-1);
	}

	.create__template:hover {
		border-color: var(--color-border-strong);
	}

	.create__template.is-selected {
		border-color: var(--color-accent);
		background: color-mix(in srgb, var(--color-accent) 8%, transparent);
	}

	.create__template input {
		margin-top: 3px;
		accent-color: var(--color-accent);
	}

	.create__template-body {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.create__template-name {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-primary);
	}

	.create__template-desc {
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.create__error {
		font-size: 0.8125rem;
		color: var(--color-danger);
	}
</style>
