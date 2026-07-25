<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		ArrowDown,
		ArrowUp,
		ChevronDown,
		ChevronRight,
		Copy,
		List,
		MoreHorizontal,
		Plus,
		RotateCcw,
		Search,
		Trash2
	} from '@lucide/svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import DraftScenePreviewDialog from './DraftScenePreviewDialog.svelte';
	import {
		CARD_STATUSES,
		INTERIOR_EXTERIOR,
		TIME_OF_DAY,
		addSceneAfter,
		addSceneBefore,
		deleteScene,
		deriveSceneRanges,
		findSceneRange,
		moveScene,
		restoreDeletedScene,
		type CardStatus,
		type DerivedScene,
		type InteriorExterior
	} from '$lib/screenplay';
	import { createSceneDraftService, type DraftScenePreview } from '$lib/scene-draft';
	import type { EditorSession } from '$lib/stores/editor-store.svelte';
	import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';

	interface Props {
		session: EditorSession;
		workspace: WorkspaceState;
		ondraftinserted?: (sceneId: string, elementId: string | null) => void;
	}

	let { session, workspace, ondraftinserted }: Props = $props();
	const draftService = createSceneDraftService();

	let lastSceneId = $state<string | null>(null);
	let confirmingDelete = $state(false);
	let moreOpen = $state(false);
	let sceneSearch = $state('');
	let moreButton = $state<HTMLButtonElement>();
	let moreMenu = $state<HTMLDivElement>();
	let draftButton = $state<HTMLButtonElement>();
	let draftSceneId = $state<string | null>(null);
	let headingDraft = $state('');
	let locationDraft = $state('');
	let timeDraft = $state('');
	let headingEditing = $state(false);
	let locationEditing = $state(false);
	let timeEditing = $state(false);
	let cardsScroller = $state<HTMLDivElement>();
	let scrollRestored = false;

	let previewOpen = $state(false);
	let previewBusy = $state(false);
	let previewInserting = $state(false);
	let previewError = $state<string | null>(null);
	let preview = $state<DraftScenePreview | null>(null);
	let previewWarnings = $state<string[]>([]);
	let previewQuestions = $state<string[]>([]);
	let previewAttempt = $state(0);
	let previewRequest = 0;
	let previewAbort: AbortController | null = null;

	const activeScene = $derived(
		session.scenes.find((scene) => scene.id === workspace.activeSceneId) ?? session.scenes[0]
	);
	const filteredScenes = $derived(
		session.scenes.filter((scene) => {
			if (workspace.cardStatusFilter && scene.cardStatus !== workspace.cardStatusFilter) {
				return false;
			}
			const query = sceneSearch.trim().toLocaleLowerCase();
			return query.length === 0 || scene.heading.toLocaleLowerCase().includes(query);
		})
	);
	const completedSceneIds = $derived(
		session.scenes.filter((scene) => scene.cardStatus === 'complete').map((scene) => scene.id)
	);
	const completedScenesCollapsed = $derived(
		completedSceneIds.length > 0 &&
			completedSceneIds.every((sceneId) => workspace.collapsedSceneIds.includes(sceneId))
	);
	const activeRange = $derived(
		activeScene ? findSceneRange(session.document, activeScene.id) : null
	);
	const boundBlockCount = $derived(
		activeRange?.elements.slice(1).filter((element) => {
			return (
				!element.hidden &&
				!element.archived &&
				!['note', 'page_break', 'act_break'].includes(element.type) &&
				element.text.trim().length > 0
			);
		}).length ?? 0
	);

	$effect(() => {
		if (!activeScene) return;
		if (draftSceneId !== activeScene.id) {
			draftSceneId = activeScene.id;
			headingDraft = activeScene.heading;
			locationDraft = activeScene.location ?? '';
			timeDraft = activeScene.timeOfDay ?? '';
			headingEditing = false;
			locationEditing = false;
			timeEditing = false;
			return;
		}
		if (!headingEditing) headingDraft = activeScene.heading;
		if (!locationEditing) locationDraft = activeScene.location ?? '';
		if (!timeEditing) timeDraft = activeScene.timeOfDay ?? '';
	});

	$effect(() => {
		const sceneId = activeScene?.id ?? null;
		if (sceneId === lastSceneId) return;
		lastSceneId = sceneId;
		confirmingDelete = false;
		moreOpen = false;
		if (sceneId && workspace.activeSceneId !== sceneId) workspace.setActiveScene(sceneId);
	});

	$effect(() => {
		if (session.scenes.length === 0) addFirstScene();
	});

	$effect(() => {
		if (!moreOpen) return;
		const onPointerDown = (event: MouseEvent) => {
			if (moreMenu?.contains(event.target as Node) || moreButton?.contains(event.target as Node)) {
				return;
			}
			moreOpen = false;
		};
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				moreOpen = false;
				queueMicrotask(() => moreButton?.focus());
				return;
			}
			if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
			const items = Array.from(
				moreMenu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
			);
			if (items.length === 0) return;
			const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
			event.preventDefault();
			if (event.key === 'Home') items[0]?.focus();
			else if (event.key === 'End') items.at(-1)?.focus();
			else if (event.key === 'ArrowDown') {
				items[(currentIndex + 1 + items.length) % items.length]?.focus();
			} else {
				items[(currentIndex - 1 + items.length) % items.length]?.focus();
			}
		};
		document.addEventListener('mousedown', onPointerDown);
		document.addEventListener('keydown', onKeydown);
		return () => {
			document.removeEventListener('mousedown', onPointerDown);
			document.removeEventListener('keydown', onKeydown);
		};
	});

	function rememberCardScene(sceneId: string): void {
		const scene = session.scenes.find((candidate) => candidate.id === sceneId);
		workspace.captureCursor(scene?.headingElementId ?? null, 0, sceneId);
	}

	function selectScene(sceneId: string): void {
		rememberCardScene(sceneId);
		if (window.matchMedia('(max-width: 760px)').matches) {
			workspace.setCardNavigatorOpen(false);
		}
	}

	async function selectAfterDocumentMutation(sceneId: string): Promise<void> {
		/*
		 * Let the derived scene list observe the canonical replacement before
		 * selecting its new id. Otherwise the active-scene fallback can briefly
		 * resolve against the old list and restore the previous card.
		 */
		await tick();
		rememberCardScene(sceneId);
	}

	function addFirstScene(): void {
		const result = addSceneBefore(session.document, null);
		session.applyCanonicalDocument(result.document);
		void selectAfterDocumentMutation(result.sceneId);
	}

	async function addRelative(placement: 'before' | 'after'): Promise<void> {
		if (!activeScene) return;
		const result =
			placement === 'before'
				? addSceneBefore(session.document, activeScene.id)
				: addSceneAfter(session.document, activeScene.id);
		session.applyCanonicalDocument(result.document);
		moreOpen = false;
		await selectAfterDocumentMutation(result.sceneId);
	}

	async function duplicateActiveScene(): Promise<void> {
		if (!activeScene) return;
		const source = activeScene;
		const result = addSceneAfter(session.document, source.id);
		session.applyCanonicalDocument(result.document);
		const heading = session.document.elements.find(
			(element) =>
				element.type === 'scene_heading' && (element.sceneId ?? element.id) === result.sceneId
		);
		if (!heading) return;
		session.updateSceneMeta(heading.id, {
			text: source.heading,
			summary: source.summary,
			keyTakeaways: source.keyTakeaways,
			cardNotes: source.cardNotes,
			plannedCharacters: source.plannedCharacters,
			status: source.status,
			cardStatus: source.cardStatus
		});
		session.notice = 'Scene card duplicated. Bound Script content was not copied.';
		moreOpen = false;
		await selectAfterDocumentMutation(result.sceneId);
	}

	function moveActiveScene(delta: -1 | 1): void {
		if (!activeScene) return;
		const index = session.scenes.findIndex((scene) => scene.id === activeScene.id);
		const nextIndex = index + delta;
		if (nextIndex < 0 || nextIndex >= session.scenes.length) return;
		session.applyCanonicalDocument(moveScene(session.document, activeScene.id, nextIndex));
		workspace.setActiveScene(activeScene.id);
		moreOpen = false;
	}

	async function deleteActiveScene(): Promise<void> {
		if (!activeScene) return;
		const index = session.scenes.findIndex((scene) => scene.id === activeScene.id);
		const result = deleteScene(session.document, activeScene.id);
		const remaining = deriveSceneRanges(result.document);
		const nextSceneId = remaining[Math.min(index, Math.max(0, remaining.length - 1))]?.id ?? null;
		session.recentlyDeletedScene = {
			tombstone: result.tombstone,
			cardSegments: [...(workspace.cardSegments[activeScene.id] ?? [])]
		};
		session.applyCanonicalDocument(result.document);
		workspace.removeSceneState(activeScene.id);
		confirmingDelete = false;
		moreOpen = false;
		session.notice = 'Scene deleted. You can restore it while this project remains open.';
		await tick();
		if (nextSceneId) rememberCardScene(nextSceneId);
		else workspace.captureCursor(null, 0, null);
	}

	async function restoreScene(): Promise<void> {
		if (!session.recentlyDeletedScene) return;
		const activeBeforeRestore = workspace.activeSceneId;
		const result = restoreDeletedScene(session.document, session.recentlyDeletedScene.tombstone);
		session.applyCanonicalDocument(result.document);
		workspace.setCardSegments(result.sceneId, session.recentlyDeletedScene.cardSegments);
		session.recentlyDeletedScene = null;
		session.notice = 'Scene restored.';
		await tick();
		const sceneToKeep =
			activeBeforeRestore &&
			session.scenes.some((candidate) => candidate.id === activeBeforeRestore)
				? activeBeforeRestore
				: result.sceneId;
		rememberCardScene(sceneToKeep);
	}

	function updateHeading(patch: {
		interiorExterior?: InteriorExterior;
		location?: string;
		timeOfDay?: string;
	}): void {
		if (!activeScene) return;
		const prefix = patch.interiorExterior ?? activeScene.interiorExterior ?? 'INT.';
		const location = (patch.location ?? activeScene.location ?? 'LOCATION').trim() || 'LOCATION';
		const time = (patch.timeOfDay ?? activeScene.timeOfDay ?? 'DAY').trim() || 'DAY';
		session.updateSceneMeta(activeScene.headingElementId, {
			text: `${prefix} ${location} - ${time}`
		});
	}

	function setCardStatus(status: CardStatus): void {
		if (!activeScene) return;
		session.updateSceneMeta(activeScene.headingElementId, { cardStatus: status });
	}

	function sceneLabel(scene: DerivedScene): string {
		return `Scene ${scene.number}: ${scene.heading}`;
	}

	function updateFullHeading(value: string): void {
		headingDraft = value;
		if (!value.trim() || !activeScene) return;
		session.updateSceneMeta(activeScene.headingElementId, { text: value });
	}

	function commitFullHeading(): void {
		headingEditing = false;
		headingDraft = headingDraft.trim().toUpperCase() || 'INT. LOCATION - DAY';
		if (!activeScene) return;
		session.updateSceneMeta(activeScene.headingElementId, { text: headingDraft });
	}

	function updateLocationDraft(value: string): void {
		locationDraft = value;
		if (value.trim()) updateHeading({ location: value });
	}

	function commitLocation(): void {
		locationEditing = false;
		locationDraft = locationDraft.trim().toUpperCase() || 'LOCATION';
		updateHeading({ location: locationDraft });
	}

	function updateTimeDraft(value: string): void {
		timeDraft = value;
		if (value.trim()) updateHeading({ timeOfDay: value });
	}

	function commitTime(): void {
		timeEditing = false;
		timeDraft = timeDraft.trim().toUpperCase() || 'DAY';
		updateHeading({ timeOfDay: timeDraft });
	}

	function updateTakeaways(value: string): void {
		if (!activeScene) return;
		session.updateSceneMeta(activeScene.headingElementId, {
			keyTakeaways: value
				.split(/\r?\n/u)
				.map((line) => line.trim())
				.filter(Boolean)
		});
	}

	function updatePlannedCharacters(value: string): void {
		if (!activeScene) return;
		session.updateSceneMeta(activeScene.headingElementId, {
			plannedCharacters: Array.from(
				new Set(
					value
						.split(/[,\r\n]+/u)
						.map((name) => name.trim().toUpperCase())
						.filter(Boolean)
				)
			)
		});
	}

	function toggleMore(): void {
		moreOpen = !moreOpen;
		confirmingDelete = false;
		if (moreOpen) {
			queueMicrotask(() =>
				moreMenu?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
			);
		}
	}

	function requestDelete(): void {
		confirmingDelete = true;
		queueMicrotask(() =>
			moreMenu?.querySelector<HTMLButtonElement>('[role="menuitem"].is-danger')?.focus()
		);
	}

	function cancelDelete(): void {
		confirmingDelete = false;
		queueMicrotask(() =>
			moreMenu?.querySelector<HTMLButtonElement>('[role="menuitem"].is-danger')?.focus()
		);
	}

	function goToNextScene(): void {
		if (!activeScene) return;
		const index = session.scenes.findIndex((scene) => scene.id === activeScene.id);
		const next = session.scenes[index + 1];
		if (next) selectScene(next.id);
		else void addRelative('after');
		moreOpen = false;
	}

	function openBoundScript(): void {
		if (!activeScene) return;
		workspace.captureCursor(activeScene.headingElementId, 0, activeScene.id);
		workspace.setWritingMode('bound');
		session.updateWritingMode('bound');
		requestAnimationFrame(() => session.focusEditor());
	}

	function toggleCompletedScenes(): void {
		const completed = session.scenes.filter((scene) => scene.cardStatus === 'complete');
		const collapse = !completedScenesCollapsed;
		for (const scene of completed) workspace.setSceneCollapsed(scene.id, collapse);
	}

	function isAbortError(error: unknown): boolean {
		return (
			(error instanceof DOMException && error.name === 'AbortError') ||
			(error instanceof Error && error.name === 'AbortError')
		);
	}

	async function prepareDraft(attempt = 0): Promise<void> {
		if (!activeScene || previewInserting) return;
		const sceneId = activeScene.id;
		const request = ++previewRequest;
		previewAbort?.abort();
		previewAbort = new AbortController();
		previewAttempt = attempt;
		previewOpen = true;
		previewBusy = true;
		previewError = null;
		preview = null;
		previewWarnings = [];
		previewQuestions = [];
		try {
			const result = await draftService.prepare(session.document, sceneId, {
				attempt,
				signal: previewAbort.signal
			});
			if (request !== previewRequest || previewAbort.signal.aborted) return;
			preview = result;
			previewWarnings = [...result.warnings];
			previewQuestions = [...result.continuityQuestions];
		} catch (error) {
			if (request !== previewRequest || isAbortError(error)) return;
			previewError =
				error instanceof Error
					? error.message
					: 'Draft could not be prepared. Check the card and try again.';
		} finally {
			if (request === previewRequest) previewBusy = false;
		}
	}

	function closePreview(): void {
		if (previewInserting) return;
		previewRequest += 1;
		previewAbort?.abort();
		previewAbort = null;
		previewOpen = false;
		previewBusy = false;
		previewError = null;
		preview = null;
		previewWarnings = [];
		previewQuestions = [];
		queueMicrotask(() => draftButton?.focus());
	}

	async function insertPreview(): Promise<void> {
		if (!preview || previewBusy || previewInserting) return;
		previewInserting = true;
		previewError = null;
		const result = await session.insertSceneDraftPreview(preview);
		previewInserting = false;
		if (!result.ok) {
			previewError = result.error;
			return;
		}
		previewOpen = false;
		previewAbort = null;
		ondraftinserted?.(preview.sceneId, result.firstElementId);
	}

	function runPrimaryAction(): void {
		if (!activeScene) return;
		if (activeScene.cardStatus !== 'complete') {
			setCardStatus('complete');
			return;
		}
		void prepareDraft(0);
	}

	function onCardScroll(): void {
		if (!scrollRestored || !cardsScroller) return;
		workspace.setCardScrollTop(cardsScroller.scrollTop);
	}

	onMount(() => {
		let secondFrame = 0;
		const firstFrame = requestAnimationFrame(() => {
			secondFrame = requestAnimationFrame(() => {
				if (cardsScroller) cardsScroller.scrollTop = workspace.cardScrollTop;
				scrollRestored = true;
			});
		});
		return () => {
			previewAbort?.abort();
			cancelAnimationFrame(firstFrame);
			cancelAnimationFrame(secondFrame);
		};
	});
</script>

<div
	bind:this={cardsScroller}
	class="cards"
	class:is-focus={workspace.focusMode}
	data-testid="scene-card-board"
	onscroll={onCardScroll}
>
	{#if !workspace.focusMode}
		<div class="cards__utility">
			<button
				type="button"
				class="cards__compact"
				aria-controls="scene-navigator"
				aria-expanded={workspace.cardNavigatorOpen}
				onclick={() => workspace.setCardNavigatorOpen(!workspace.cardNavigatorOpen)}
			>
				<List size={16} aria-hidden="true" />
				<span>Scenes</span>
			</button>
			{#if activeScene}
				<span>Scene {activeScene.number} of {session.scenes.length}</span>
			{/if}
			<span class="cards__save" data-status={session.saveStatus} aria-live="polite">
				{session.saveStatus === 'saving'
					? 'Saving'
					: session.saveStatus === 'error'
						? 'Save failed'
						: session.saveStatus === 'unsaved'
							? 'Unsaved'
							: 'Saved'}
			</span>
		</div>
	{/if}

	{#if session.recentlyDeletedScene && !workspace.focusMode}
		<div class="cards__recovery" role="status">
			<span>Scene deleted.</span>
			<button type="button" onclick={restoreScene}><RotateCcw size={15} /> Undo</button>
		</div>
	{/if}

	{#if session.scenes.length === 0}
		<section class="cards__onboarding" aria-labelledby="first-scene-heading">
			<h2 id="first-scene-heading">Preparing your first scene</h2>
		</section>
	{:else if activeScene && activeRange}
		<div class="cards__workspace" class:has-navigator={workspace.cardNavigatorOpen}>
			{#if workspace.cardNavigatorOpen && !workspace.focusMode}
				<aside id="scene-navigator" class="cards__rail" aria-label="Scene navigator">
					<div class="cards__rail-head">
						<label class="cards__search">
							<span class="sr-only">Search scenes</span>
							<Search size={14} aria-hidden="true" />
							<input
								type="search"
								placeholder="Search scenes"
								value={sceneSearch}
								oninput={(event) => (sceneSearch = event.currentTarget.value)}
							/>
						</label>
						<label class="cards__filter">
							<span class="sr-only">Filter scenes by status</span>
							<select
								aria-label="Filter scenes by status"
								value={workspace.cardStatusFilter ?? ''}
								onchange={(event) =>
									workspace.setCardStatusFilter(
										(event.currentTarget.value || null) as CardStatus | null
									)}
							>
								<option value="">All statuses</option>
								{#each CARD_STATUSES as status (status)}
									<option value={status}>{status[0].toUpperCase() + status.slice(1)}</option>
								{/each}
							</select>
						</label>
						<button
							type="button"
							class="cards__collapse-all"
							disabled={completedSceneIds.length === 0}
							onclick={toggleCompletedScenes}
						>
							{completedScenesCollapsed ? 'Expand completed' : 'Collapse completed'}
						</button>
					</div>
					<ol class="cards__scene-list">
						{#each filteredScenes as scene (scene.id)}
							{@const collapsed = workspace.collapsedSceneIds.includes(scene.id)}
							<li class:is-collapsed={collapsed}>
								<button
									type="button"
									class="cards__scene-select"
									class:is-active={scene.id === activeScene.id}
									aria-current={scene.id === activeScene.id ? 'true' : undefined}
									onclick={() => selectScene(scene.id)}
								>
									<span class="cards__scene-num">{scene.number}</span>
									<span class="cards__scene-name">{scene.heading}</span>
									<span class="cards__scene-status" data-status={scene.cardStatus}>
										{scene.cardStatus === 'complete' ? 'Complete' : scene.cardStatus}
									</span>
								</button>
								{#if scene.cardStatus === 'complete'}
									<button
										type="button"
										class="cards__scene-collapse"
										aria-label={`${collapsed ? 'Expand' : 'Collapse'} completed Scene ${scene.number}`}
										aria-expanded={!collapsed}
										onclick={() => workspace.setSceneCollapsed(scene.id, !collapsed)}
									>
										{#if collapsed}<ChevronRight size={13} />{:else}<ChevronDown size={13} />{/if}
									</button>
								{/if}
							</li>
						{/each}
					</ol>
					{#if filteredScenes.length === 0}
						<p class="cards__no-scenes" role="status">No matching scenes.</p>
					{/if}
				</aside>
			{/if}

			<main class="scene-card" aria-label={sceneLabel(activeScene)}>
				<header class="scene-card__topline">
					<div class="scene-card__heading">
						<p>Scene {activeScene.number}</p>
						<input
							type="text"
							aria-label="Scene heading"
							value={headingDraft}
							onfocus={() => (headingEditing = true)}
							oninput={(event) => updateFullHeading(event.currentTarget.value)}
							onblur={commitFullHeading}
						/>
					</div>
					{#if !workspace.focusMode}
						<div class="scene-card__top-actions">
							<button
								type="button"
								class="cards__compact"
								aria-controls="scene-card-details"
								aria-expanded={workspace.cardDetailsOpen}
								onclick={() => workspace.setCardDetailsOpen(!workspace.cardDetailsOpen)}
							>
								Details
								{#if workspace.cardDetailsOpen}
									<ChevronDown size={14} aria-hidden="true" />
								{:else}
									<ChevronRight size={14} aria-hidden="true" />
								{/if}
							</button>
							<div class="scene-card__more">
								<button
									bind:this={moreButton}
									type="button"
									class="cards__compact"
									aria-label="More scene actions"
									aria-haspopup="menu"
									aria-expanded={moreOpen}
									onclick={toggleMore}
								>
									<MoreHorizontal size={18} aria-hidden="true" />
									<span>More</span>
								</button>
								{#if moreOpen}
									<div
										bind:this={moreMenu}
										class="scene-card__more-menu"
										role="menu"
										aria-label="Scene actions"
									>
										<button type="button" role="menuitem" onclick={goToNextScene}>
											Next scene
										</button>
										<button
											type="button"
											role="menuitem"
											disabled={activeScene.number === 1}
											onclick={() => moveActiveScene(-1)}
										>
											<ArrowUp size={15} aria-hidden="true" /> Move earlier
										</button>
										<button
											type="button"
											role="menuitem"
											disabled={activeScene.number === session.scenes.length}
											onclick={() => moveActiveScene(1)}
										>
											<ArrowDown size={15} aria-hidden="true" /> Move later
										</button>
										<button type="button" role="menuitem" onclick={() => addRelative('before')}>
											<Plus size={15} aria-hidden="true" /> Add before
										</button>
										<button type="button" role="menuitem" onclick={() => addRelative('after')}>
											<Plus size={15} aria-hidden="true" /> Add after
										</button>
										<button type="button" role="menuitem" onclick={duplicateActiveScene}>
											<Copy size={15} aria-hidden="true" /> Duplicate card
										</button>
										{#if confirmingDelete}
											<p class="scene-card__delete-note">
												This also deletes the linked Bound Script scene.
											</p>
											<button
												type="button"
												role="menuitem"
												class="is-danger"
												onclick={deleteActiveScene}
											>
												Confirm delete
											</button>
											<button type="button" role="menuitem" onclick={cancelDelete}>Cancel</button>
										{:else}
											<button
												type="button"
												role="menuitem"
												class="is-danger"
												onclick={requestDelete}
											>
												<Trash2 size={15} aria-hidden="true" /> Delete scene
											</button>
										{/if}
									</div>
								{/if}
							</div>
						</div>
					{/if}
				</header>

				<section class="scene-card__outline" aria-label="Scene outline">
					<label for="scene-what-happens">What Happens</label>
					<textarea
						id="scene-what-happens"
						data-testid="scene-what-happens"
						rows="10"
						value={activeScene.summary ?? ''}
						placeholder="Describe the visible turns of the scene."
						oninput={(event) =>
							session.updateSceneMeta(activeScene.headingElementId, {
								summary: event.currentTarget.value || null
							})}></textarea>
					<div class="scene-card__bound-status">
						<span>
							Bound Script: {boundBlockCount === 0
								? 'empty'
								: `${boundBlockCount} ${boundBlockCount === 1 ? 'block' : 'blocks'}`}
						</span>
						<button type="button" onclick={openBoundScript}>Open Bound Script</button>
					</div>
				</section>

				{#if workspace.cardDetailsOpen && !workspace.focusMode}
					<section
						id="scene-card-details"
						class="scene-card__details-panel"
						aria-label="Scene details"
					>
						<div class="scene-card__fields">
							<label>
								<span>INT./EXT.</span>
								<select
									aria-label="Interior or exterior"
									value={activeScene.interiorExterior ?? 'INT.'}
									onchange={(event) =>
										updateHeading({
											interiorExterior: event.currentTarget.value as InteriorExterior
										})}
								>
									{#each INTERIOR_EXTERIOR as value (value)}<option {value}>{value}</option>{/each}
								</select>
							</label>
							<label class="scene-card__location">
								<span>Location</span>
								<input
									type="text"
									aria-label="Location"
									list="scene-card-locations"
									value={locationDraft}
									placeholder="LOCATION"
									onfocus={() => (locationEditing = true)}
									oninput={(event) => updateLocationDraft(event.currentTarget.value)}
									onblur={commitLocation}
								/>
								<datalist id="scene-card-locations">
									{#each session.locations as location (location.name)}
										<option value={location.name}></option>
									{/each}
								</datalist>
							</label>
							<label>
								<span>Time of day</span>
								<input
									type="text"
									aria-label="Time of day"
									list="scene-card-times"
									value={timeDraft}
									placeholder="DAY"
									onfocus={() => (timeEditing = true)}
									oninput={(event) => updateTimeDraft(event.currentTarget.value)}
									onblur={commitTime}
								/>
								<datalist id="scene-card-times">
									{#each TIME_OF_DAY as value (value)}<option {value}></option>{/each}
								</datalist>
							</label>
							<label>
								<span>Status</span>
								<select
									aria-label="Scene status"
									value={activeScene.cardStatus}
									onchange={(event) => setCardStatus(event.currentTarget.value as CardStatus)}
								>
									{#each CARD_STATUSES as status (status)}
										<option value={status}>{status[0].toUpperCase() + status.slice(1)}</option>
									{/each}
								</select>
							</label>
						</div>

						<div class="scene-card__details">
							<label>
								<span>Key Takeaways <small>optional</small></span>
								<textarea
									rows="3"
									value={activeScene.keyTakeaways.join('\n')}
									placeholder="One subtext cue per line"
									oninput={(event) => updateTakeaways(event.currentTarget.value)}></textarea>
								<small>These guide subtext and are never copied as spoken lines.</small>
							</label>
							<label>
								<span>Notes <small>optional</small></span>
								<textarea
									rows="3"
									value={activeScene.cardNotes ?? ''}
									placeholder="Private outline guidance"
									oninput={(event) =>
										session.updateSceneMeta(activeScene.headingElementId, {
											cardNotes: event.currentTarget.value || null
										})}></textarea>
								<small>Card notes stay out of screenplay exports.</small>
							</label>
							<label class="scene-card__characters">
								<span>Characters <small>optional, comma separated</small></span>
								<textarea
									rows="2"
									value={activeScene.plannedCharacters.join(', ')}
									placeholder="MAYA, JONAS"
									oninput={(event) => updatePlannedCharacters(event.currentTarget.value)}
								></textarea>
								<small>Only listed or existing project characters can receive dialogue.</small>
							</label>
						</div>
					</section>
				{/if}

				<footer class="scene-card__actions">
					<Button
						bind:element={draftButton}
						aria-haspopup={activeScene.cardStatus === 'complete' ? 'dialog' : undefined}
						onclick={runPrimaryAction}
					>
						{activeScene.cardStatus === 'complete' ? 'Draft Scene' : 'Finish scene'}
					</Button>
				</footer>
			</main>
		</div>
	{/if}
</div>

{#if previewOpen}
	<DraftScenePreviewDialog
		slugline={preview?.slugline ?? activeScene?.heading ?? ''}
		fountain={preview?.fountain ?? ''}
		bodyElements={preview?.bodyElements ?? []}
		sceneNumber={activeScene?.number}
		warnings={previewWarnings}
		continuityQuestions={previewQuestions}
		busy={previewBusy}
		inserting={previewInserting}
		error={previewError}
		oncancel={closePreview}
		ontryagain={() => prepareDraft(previewAttempt + 1)}
		oninsert={insertPreview}
		ondismisswarning={(index) =>
			(previewWarnings = previewWarnings.filter((_, candidate) => candidate !== index))}
		ondismissquestion={(index) =>
			(previewQuestions = previewQuestions.filter((_, candidate) => candidate !== index))}
	/>
{/if}

<style>
	.cards {
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: auto;
		padding: var(--space-5);
		background: var(--color-background);
	}

	.cards.is-focus {
		padding: 72px var(--space-4) var(--space-6);
	}

	.cards__utility {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		max-width: 920px;
		margin: 0 auto var(--space-3);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.cards__compact {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: 34px;
		padding: 0 var(--space-3);
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		background: transparent;
		font-size: 0.75rem;
		font-weight: 600;
	}

	.cards__compact:hover {
		border-color: var(--color-border-default);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.cards__save {
		margin-left: auto;
	}

	.cards__save[data-status='saved'] {
		color: var(--color-success);
	}

	.cards__save[data-status='error'] {
		color: var(--color-danger);
	}

	.cards__recovery {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		max-width: 920px;
		margin: 0 auto var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
	}

	.cards__recovery button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--color-accent-bright);
		font-weight: 600;
	}

	.cards__onboarding {
		max-width: 720px;
		margin: var(--space-12) auto;
		padding: var(--space-6);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
	}

	.cards__onboarding h2 {
		font-size: 1rem;
		color: var(--color-text-secondary);
	}

	.cards__workspace {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: var(--space-3);
		max-width: 920px;
		margin: 0 auto;
	}

	.cards__workspace.has-navigator {
		grid-template-columns: 230px minmax(0, 1fr);
		max-width: 1180px;
	}

	.cards__rail {
		position: sticky;
		top: 0;
		max-height: calc(100dvh - 190px);
		overflow: auto;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
	}

	.cards__rail-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.cards__search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 34px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		color: var(--color-text-muted);
	}

	.cards__search input {
		min-width: 0;
		width: 100%;
		border: 0;
		outline: 0;
		background: transparent;
		color: var(--color-text-primary);
		font-size: 0.75rem;
	}

	.cards__filter select {
		width: 100%;
		min-height: 32px;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
		font-size: 0.75rem;
	}

	.cards__collapse-all {
		align-self: flex-start;
		min-height: 30px;
		color: var(--color-text-muted);
		font-size: 0.6875rem;
	}

	.cards__collapse-all:hover {
		color: var(--color-text-primary);
	}

	.cards__collapse-all:disabled {
		opacity: 0.45;
	}

	.cards__scene-list {
		display: flex;
		flex-direction: column;
		padding: var(--space-2);
	}

	.cards__scene-list li {
		position: relative;
	}

	.cards__scene-select {
		display: grid;
		grid-template-columns: 26px 1fr;
		gap: 2px var(--space-2);
		width: 100%;
		min-height: 44px;
		padding: var(--space-2) 38px var(--space-2) var(--space-2);
		border-left: 2px solid transparent;
		text-align: left;
	}

	.cards__scene-select:hover,
	.cards__scene-select.is-active {
		background: var(--color-surface-2);
	}

	.cards__scene-select.is-active {
		border-left-color: var(--color-accent);
	}

	.cards__scene-collapse {
		position: absolute;
		right: var(--space-2);
		bottom: 4px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		color: var(--color-text-muted);
	}

	.cards__scene-list li.is-collapsed .cards__scene-name {
		display: none;
	}

	.cards__scene-num {
		grid-row: 1 / 3;
		font: 600 0.6875rem var(--font-mono);
		color: var(--color-text-muted);
	}

	.cards__scene-name {
		overflow: hidden;
		font-size: 0.75rem;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-primary);
	}

	.cards__scene-status {
		font-size: 0.625rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.cards__no-scenes {
		padding: var(--space-4);
		font-size: 0.75rem;
		color: var(--color-text-muted);
	}

	.scene-card {
		min-width: 0;
		border: 1px solid var(--color-border-subtle);
		border-radius: var(--radius-sm);
		background: var(--color-surface-1);
	}

	.scene-card__topline {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.scene-card__heading {
		flex: 1;
		min-width: 0;
	}

	.scene-card__heading p {
		font-size: 0.6875rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.1em;
		color: var(--color-accent-bright);
	}

	.scene-card__heading input {
		width: 100%;
		margin-top: 2px;
		padding: 3px 0;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		outline: 0;
		background: transparent;
		font: 600 0.9375rem var(--font-mono);
		text-transform: uppercase;
		color: var(--color-text-primary);
	}

	.scene-card__heading input:hover {
		border-color: var(--color-border-subtle);
	}

	.scene-card__heading input:focus-visible {
		padding-inline: var(--space-2);
		border-color: var(--color-accent);
		background: var(--color-surface-2);
	}

	.scene-card__top-actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.scene-card__more {
		position: relative;
	}

	.scene-card__more-menu {
		position: absolute;
		top: calc(100% + 6px);
		right: 0;
		z-index: 20;
		width: 210px;
		padding: var(--space-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		box-shadow: var(--shadow-panel);
	}

	.scene-card__more-menu button {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		min-height: 34px;
		padding: 0 var(--space-2);
		border-radius: var(--radius-sm);
		color: var(--color-text-secondary);
		font-size: 0.75rem;
		text-align: left;
	}

	.scene-card__more-menu button:hover:not(:disabled),
	.scene-card__more-menu button:focus-visible {
		background: var(--color-surface-3);
		color: var(--color-text-primary);
	}

	.scene-card__more-menu button.is-danger,
	.scene-card__delete-note {
		color: var(--color-danger);
	}

	.scene-card__more-menu button:disabled {
		opacity: 0.4;
	}

	.scene-card__delete-note {
		padding: var(--space-2);
		font-size: 0.6875rem;
		line-height: 1.35;
	}

	.scene-card__outline {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-5) var(--space-4) var(--space-4);
	}

	.scene-card__outline > label {
		font-size: 0.75rem;
		font-weight: 650;
		color: var(--color-text-secondary);
	}

	.scene-card__outline > textarea {
		min-height: 260px;
		resize: vertical;
		padding: var(--space-4);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		outline: 0;
		background: var(--color-background);
		color: var(--color-text-primary);
		font: 400 1rem/1.65 var(--font-sans);
	}

	.scene-card__outline > textarea:focus-visible {
		border-color: var(--color-accent);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-accent) 18%, transparent);
	}

	.scene-card__bound-status {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		font-size: 0.6875rem;
		color: var(--color-text-secondary);
	}

	.scene-card__bound-status button {
		min-height: 32px;
		color: var(--color-accent-bright);
		font-weight: 600;
	}

	.scene-card__details-panel {
		border-top: 1px solid var(--color-border-subtle);
		background: color-mix(in srgb, var(--color-surface-2) 45%, transparent);
	}

	.scene-card__fields {
		display: grid;
		grid-template-columns: 120px minmax(180px, 1fr) minmax(140px, 0.6fr) 130px;
		gap: var(--space-3);
		padding: var(--space-4);
	}

	.scene-card__fields label,
	.scene-card__details label {
		display: flex;
		flex-direction: column;
		gap: 5px;
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}

	.scene-card__fields input,
	.scene-card__fields select,
	.scene-card__details textarea {
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		color: var(--color-text-primary);
	}

	.scene-card__fields input,
	.scene-card__fields select {
		height: 36px;
		padding: 0 var(--space-2);
		font-size: 0.8125rem;
		text-transform: uppercase;
	}

	.scene-card__details {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		padding: 0 var(--space-4) var(--space-4);
	}

	.scene-card__details textarea {
		min-height: 72px;
		resize: vertical;
		padding: var(--space-2);
		font-size: 0.8125rem;
		line-height: 1.45;
		text-transform: none;
		letter-spacing: 0;
	}

	.scene-card__details small {
		font-weight: 400;
		text-transform: none;
		letter-spacing: 0;
		color: var(--color-text-muted);
	}

	.scene-card__characters {
		grid-column: 1 / -1;
	}

	.scene-card__actions {
		display: flex;
		justify-content: flex-end;
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--color-border-subtle);
	}

	.scene-card__actions :global(button) {
		min-height: 36px;
		padding-inline: var(--space-4);
	}

	.cards.is-focus .scene-card {
		border: 0;
		background: transparent;
	}

	.cards.is-focus .scene-card__topline,
	.cards.is-focus .scene-card__actions {
		padding-inline: 0;
		border-color: transparent;
	}

	.cards.is-focus .scene-card__outline {
		padding-inline: 0;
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

	@media (max-width: 900px) {
		.cards__workspace.has-navigator {
			grid-template-columns: 1fr;
			max-width: 920px;
		}

		.cards__rail {
			position: static;
			max-height: 240px;
		}

		.scene-card__fields {
			grid-template-columns: 1fr 1fr;
		}
	}

	@media (max-width: 640px) {
		.cards {
			padding: var(--space-3) var(--space-2);
		}

		.cards.is-focus {
			padding-top: 64px;
		}

		.scene-card__topline {
			align-items: flex-start;
			gap: var(--space-2);
			padding-inline: var(--space-3);
		}

		.scene-card__more .cards__compact span {
			display: none;
		}

		.scene-card__outline {
			padding-inline: var(--space-3);
		}

		.scene-card__outline > textarea {
			min-height: 220px;
		}

		.scene-card__fields,
		.scene-card__details {
			grid-template-columns: 1fr;
		}

		.scene-card__characters {
			grid-column: auto;
		}
	}

	@media (pointer: coarse) {
		.cards__compact,
		.cards__collapse-all,
		.cards__scene-collapse,
		.cards__search,
		.cards__filter select,
		.scene-card__heading input,
		.scene-card__fields input,
		.scene-card__fields select,
		.scene-card__more-menu button,
		.scene-card__bound-status button {
			min-height: 44px;
		}

		.cards__scene-collapse {
			width: 44px;
			height: 44px;
			bottom: 0;
		}
	}
</style>
