import {
	buildDocument,
	collectCharacterUsage,
	computeDocumentStatistics,
	createAction,
	createNote,
	deriveLocations,
	deriveOutline,
	deriveScenes,
	documentWordCount,
	estimateElementPages,
	proseMirrorToDocument,
	proseMirrorToElements,
	normalizeScreenplayEditorElements,
	findSceneRange,
	parseSceneHeading,
	sortElementsByPosition,
	replaceElement,
	scriptDocumentSchema,
	serializeToFountain,
	serializeToJson,
	serializeToPlainText,
	insertSceneDraft,
	type CharacterUsage,
	type DerivedLocation,
	type DerivedScene,
	type DeletedSceneTombstone,
	type DocumentStatistics,
	type ElementType,
	type OutlineEntry,
	type ScriptDocument,
	type SceneStatus,
	type CardStatus
} from '$lib/screenplay';
import {
	INTERCHANGE_FORMAT_LABEL,
	parseInterchange,
	serializeInterchange,
	type InterchangeImportFormat,
	type InterchangeImportResult
} from '$lib/screenplay/interchange';
import type { JSONContent } from '@tiptap/core';
import { documentsRepo, snapshotsRepo, sessionsRepo, type WritingSession } from '$lib/db';
import { projectSchema, type Project } from '$lib/project/types';
import type { WritingMode } from '$lib/project/types';
import { NAMED_DRAFT_NAME_MAX_LENGTH, type RevisionColor } from '$lib/screenplay/revision-colors';
import { generateId } from '$lib/util/id';
import { nowIso } from '$lib/util/time';
import { logInternalError, storageFailureMessage } from '$lib/util/logging';
import type { DraftScenePreview } from '$lib/scene-draft';

export type SaveStatus = 'unsaved' | 'saving' | 'saved' | 'error';

/** Imperative operations the Tiptap component registers with the session. */
export interface EditorBridge {
	setBlockType: (type: ElementType) => void;
	applyBlockType: (type: ElementType) => void;
	openElementMenu: () => void;
	undo: () => void;
	redo: () => void;
	focus: () => void;
	scrollToScene: (headingElementId: string) => void;
}

export type EditorScope =
	| { kind: 'document' }
	| {
			kind: 'scene';
			sceneId: string;
			/** Inclusive first body element; omit to start after the heading. */
			startElementId?: string | null;
			/** Exclusive next segment anchor; omit to continue to the next heading. */
			endElementId?: string | null;
	  };

export interface SelectionInfo {
	elementType: ElementType;
	elementId: string | null;
	blockIndex: number;
	blockCount: number;
	selectionSize: number;
	sceneId: string | null;
	cursorOffset: number;
}

export interface SearchMatch {
	elementId: string;
	start: number;
	length: number;
}

export type InsertSceneDraftSessionResult =
	{ ok: true; firstElementId: string | null } | { ok: false; error: string };

/**
 * Build a safety-snapshot label that always fits the named-draft limit, keeping
 * the prefix intact so the reason for the snapshot stays readable in history.
 */
function safetySnapshotLabel(prefix: string, subject: string): string {
	return `${prefix}${subject.slice(0, NAMED_DRAFT_NAME_MAX_LENGTH - prefix.length).trimEnd()}`;
}

const AUTOSAVE_DELAY_MS = 800;
const STATISTICS_DELAY_MS = 180;
const AUTOSNAPSHOT_REVISION_INTERVAL = 40;
const SESSION_IDLE_MS = 60_000;

/**
 * The single source of truth for an open project. It owns the canonical
 * document, mediates edits from the Tiptap bridge, derives every panel view,
 * and manages autosave, snapshots and writing-session tracking.
 */
export class EditorSession {
	project = $state<Project>() as Project;
	document = $state<ScriptDocument>() as ScriptDocument;
	saveStatus = $state<SaveStatus>('saved');
	saveError = $state<string | null>(null);
	lastSavedAt = $state<string | null>(null);
	selection = $state<SelectionInfo>({
		elementType: 'action',
		elementId: null,
		blockIndex: 0,
		blockCount: 1,
		selectionSize: 0,
		sceneId: null,
		cursorOffset: 0
	});
	/** Bumped whenever the document must be pushed back into the editor. */
	reloadToken = $state(0);
	notice = $state<string | null>(null);
	recentlyDeletedScene = $state<{
		tombstone: DeletedSceneTombstone;
		cardSegments: string[];
	} | null>(null);

	search = $state({
		query: '',
		replacement: '',
		caseSensitive: false,
		activeIndex: 0
	});

	sessionTotals = $state({
		totalActiveMs: 0,
		todayActiveMs: 0,
		wordsAddedToday: 0,
		pagesAddedToday: 0
	});
	currentSessionMs = $state(0);

	elementPages = $derived<ReadonlyMap<string, number>>(estimateElementPages(this.document));
	scenes = $derived<DerivedScene[]>(deriveScenes(this.document, this.elementPages));
	outline = $derived<OutlineEntry[]>(deriveOutline(this.document, this.scenes));
	locations = $derived<DerivedLocation[]>(deriveLocations(this.document, this.scenes));
	characters = $derived<CharacterUsage[]>(collectCharacterUsage(this.document));
	statistics = $state<DocumentStatistics>() as DocumentStatistics;
	searchMatches = $derived<SearchMatch[]>(this.computeMatches());

	private bridge: EditorBridge | null = null;
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private statisticsTimer: ReturnType<typeof setTimeout> | null = null;
	private saveInFlight: Promise<void> | null = null;
	private changeVersion = 0;
	private savedVersion = 0;
	private lastSnapshotRevision: number | null = null;
	private disposed = false;
	private disposePromise: Promise<void> | null = null;

	private session: WritingSession | null = null;
	private lastWordCount = 0;
	private lastActivityAt = 0;
	private sessionScenes: Record<string, true> = {};

	constructor(project: Project, document: ScriptDocument) {
		this.project = project;
		this.document = document;
		this.lastSavedAt = project.updatedAt;
		this.lastWordCount = documentWordCount(document);
		this.refreshStatistics();
	}

	registerBridge(bridge: EditorBridge): void {
		if (this.disposed) return;
		this.bridge = bridge;
	}

	unregisterBridge(): void {
		this.bridge = null;
	}

	onEditorUpdate(pmDoc: JSONContent): void {
		if (this.disposed) return;
		const next = proseMirrorToDocument(pmDoc, this.document);
		this.document = next;
		this.trackActivity(next);
		this.markDirty();
	}

	/**
	 * Resolve the half-open element range a scoped editor is bound to. Anchors
	 * that no longer exist fall back to the whole scene body rather than
	 * collapsing the range, so a stale card anchor can never silently hide or
	 * truncate screenplay content.
	 */
	private resolveScopeRange(
		ordered: readonly ScriptDocument['elements'][number][],
		scope: Exclude<EditorScope, { kind: 'document' }>
	): { startIndex: number; endIndex: number } | null {
		const scene = findSceneRange(this.document, scope.sceneId);
		if (!scene) return null;

		let startIndex = scene.startIndex + 1;
		if (scope.startElementId) {
			const candidate = ordered.findIndex(
				(element, index) =>
					index > scene.startIndex && index < scene.endIndex && element.id === scope.startElementId
			);
			if (candidate >= 0) startIndex = candidate;
		}

		let endIndex = scene.endIndex;
		if (scope.endElementId) {
			const candidate = ordered.findIndex(
				(element, index) =>
					index > startIndex && index < scene.endIndex && element.id === scope.endElementId
			);
			if (candidate >= 0) endIndex = candidate;
		}

		return { startIndex, endIndex };
	}

	getEditorScopeElements(scope: EditorScope): ReadonlyArray<ScriptDocument['elements'][number]> {
		const ordered = sortElementsByPosition(this.document.elements);
		if (scope.kind === 'document') return ordered;
		const range = this.resolveScopeRange(ordered, scope);
		if (!range) return [];
		return ordered.slice(range.startIndex, range.endIndex);
	}

	onScopedEditorUpdate(
		scope: Exclude<EditorScope, { kind: 'document' }>,
		pmDoc: JSONContent
	): void {
		if (this.disposed) return;
		const ordered = sortElementsByPosition(this.document.elements);
		const range = this.resolveScopeRange(ordered, scope);
		if (!range) return;
		const { startIndex, endIndex } = range;
		const previous = ordered.slice(startIndex, endIndex);
		const edited = proseMirrorToElements(pmDoc, previous).map((element) =>
			element.type === 'scene_heading'
				? createAction({
						id: element.id,
						text: element.text,
						position: element.position,
						sceneId: scope.sceneId,
						characterId: element.characterId,
						formatting: element.formatting,
						createdAt: element.createdAt,
						updatedAt: element.updatedAt,
						revision: element.revision,
						hidden: element.hidden,
						archived: element.archived
					})
				: element
		);
		const elements = normalizeScreenplayEditorElements([
			...ordered.slice(0, startIndex),
			...edited,
			...ordered.slice(endIndex)
		]);
		const next = buildDocument(this.document, elements);
		this.document = next;
		this.trackActivity(next);
		this.markDirty();
	}

	onSelectionUpdate(info: SelectionInfo): void {
		this.selection = info;
	}

	get activeSceneId(): string | null {
		return this.selection.sceneId;
	}

	private scheduleSave(): void {
		if (this.disposed) return;
		if (this.saveTimer) clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => this.saveNow(), AUTOSAVE_DELAY_MS);
	}

	private refreshStatistics(document: ScriptDocument = this.document): DocumentStatistics {
		const pages = estimateElementPages(document);
		const statistics = computeDocumentStatistics(document, Math.max(1, ...pages.values()));
		this.statistics = statistics;
		return statistics;
	}

	private scheduleStatistics(): void {
		if (this.disposed) return;
		if (this.statisticsTimer) clearTimeout(this.statisticsTimer);
		this.statisticsTimer = setTimeout(() => {
			this.statisticsTimer = null;
			if (!this.disposed) this.refreshStatistics();
		}, STATISTICS_DELAY_MS);
	}

	private markDirty(): void {
		if (this.disposed) return;
		this.changeVersion += 1;
		this.saveStatus = 'unsaved';
		this.scheduleStatistics();
		this.scheduleSave();
	}

	async saveNow(): Promise<void> {
		if (this.disposed) return;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		if (this.saveInFlight) {
			await this.saveInFlight;
			if (!this.disposed && this.savedVersion < this.changeVersion) await this.saveNow();
			return;
		}
		const version = this.changeVersion;
		const document = scriptDocumentSchema.parse(this.document);
		const project = this.project;
		let failed = false;
		this.saveStatus = 'saving';
		this.saveError = null;
		this.saveInFlight = (async () => {
			if (this.disposed) return;
			if (this.statisticsTimer) {
				clearTimeout(this.statisticsTimer);
				this.statisticsTimer = null;
			}
			const stats = this.refreshStatistics(document);
			if (this.session) this.session.pageCountEnd = stats.pages;
			const updatedProject = projectSchema.parse({
				...project,
				pageCount: stats.pages,
				estimatedRuntimeMinutes: stats.estimatedRuntimeMinutes,
				updatedAt: nowIso()
			});
			await documentsRepo.saveProjectAndDocument(updatedProject, document);
			if (this.disposed) return;
			this.project = {
				...this.project,
				pageCount: updatedProject.pageCount,
				estimatedRuntimeMinutes: updatedProject.estimatedRuntimeMinutes,
				updatedAt: updatedProject.updatedAt
			};
			try {
				await this.maybeAutoSnapshot(document);
			} catch (error) {
				logInternalError('snapshot-save', error);
				this.notice = storageFailureMessage(
					error,
					'Your screenplay was saved, but recovery history could not be updated. Retry Save Now.'
				);
			}
			try {
				await this.flushSession();
			} catch (error) {
				logInternalError('session-save', error);
			}
			this.savedVersion = Math.max(this.savedVersion, version);
			this.saveStatus = this.savedVersion === this.changeVersion ? 'saved' : 'unsaved';
			this.lastSavedAt = updatedProject.updatedAt;
		})().catch((error: unknown) => {
			if (this.disposed) return;
			logInternalError('autosave', error);
			failed = true;
			this.saveStatus = 'error';
			this.saveError = storageFailureMessage(
				error,
				'Your latest changes could not be saved locally. Retry or export a .cadence project file.'
			);
		});
		await this.saveInFlight;
		this.saveInFlight = null;
		if (!this.disposed && this.savedVersion < this.changeVersion && !failed) await this.saveNow();
	}

	private async maybeAutoSnapshot(document: ScriptDocument): Promise<void> {
		if (this.disposed) return;
		if (this.lastSnapshotRevision === null) {
			const latestSnapshot = await snapshotsRepo.latestSnapshot(document.id);
			this.lastSnapshotRevision =
				latestSnapshot === undefined || latestSnapshot.revision > document.revision
					? 1
					: latestSnapshot.revision;
		}
		// Imports and other whole-document replacements can restart revision
		// numbering. Rebase to the schema's first revision so progress survives
		// another reopen even when older history has larger revision numbers.
		if (document.revision < this.lastSnapshotRevision) {
			this.lastSnapshotRevision = 1;
		}
		if (document.revision - this.lastSnapshotRevision < AUTOSNAPSHOT_REVISION_INTERVAL) return;
		const snapshot = await snapshotsRepo.createSnapshot({ document, kind: 'auto', label: null });
		this.lastSnapshotRevision = snapshot.revision;
	}

	// Element operations delegate to the editor bridge.

	setBlockType(type: ElementType): void {
		this.bridge?.setBlockType(type);
	}

	applyBlockType(type: ElementType): void {
		this.bridge?.applyBlockType(type);
	}

	openElementMenu(): void {
		this.bridge?.openElementMenu();
	}

	undo(): void {
		this.bridge?.undo();
	}

	redo(): void {
		this.bridge?.redo();
	}

	focusEditor(): void {
		this.bridge?.focus();
	}

	scrollToScene(headingElementId: string): void {
		this.bridge?.scrollToScene(headingElementId);
	}

	// Document replacement supports import, restore, and find/replace.

	private replaceDocument(next: ScriptDocument, reload: boolean): void {
		this.document = next;
		this.lastWordCount = documentWordCount(next);
		// The editor reloads from the document without emitting an update, so no
		// echo needs to be suppressed here.
		if (reload) this.reloadToken += 1;
		this.markDirty();
	}

	applyCanonicalDocument(next: ScriptDocument, reload = true): void {
		if (next.id !== this.document.id || next.projectId !== this.project.id) {
			throw new Error('A screenplay change targeted a different project.');
		}
		this.replaceDocument(scriptDocumentSchema.parse(next), reload);
	}

	private documentWithTitle(title: string): ScriptDocument {
		const timestamp = nowIso();
		const elements = this.document.elements.map((element) =>
			element.type === 'title_page_field' && element.metadata.field === 'title'
				? {
						...element,
						text: title,
						updatedAt: timestamp,
						revision: element.revision + 1
					}
				: element
		);
		return buildDocument({ ...this.document, title }, elements, timestamp);
	}

	updateTitle(title: string): void {
		const trimmed = title.trim() || 'Untitled';
		this.project = { ...this.project, title: trimmed };
		this.document = this.documentWithTitle(trimmed);
		this.markDirty();
	}

	updateProjectSettings(patch: Partial<Pick<Project, 'title' | 'status' | 'format'>>): void {
		const title = patch.title !== undefined ? patch.title.trim() || 'Untitled' : this.project.title;
		this.project = { ...this.project, ...patch, title };
		if (patch.title !== undefined) this.document = this.documentWithTitle(title);
		this.markDirty();
	}

	updateDraftingSettings(settings: ScriptDocument['metadata']['drafting']): void {
		this.document = {
			...this.document,
			metadata: {
				...this.document.metadata,
				drafting: settings
			}
		};
		this.markDirty();
	}

	updateWritingMode(writingMode: WritingMode): void {
		if (this.project.writingMode === writingMode) return;
		this.project = { ...this.project, writingMode };
		this.markDirty();
	}

	updateSceneMeta(
		headingElementId: string,
		patch: {
			sceneNumber?: string | null;
			summary?: string | null;
			keyTakeaways?: string[];
			cardNotes?: string | null;
			plannedCharacters?: string[];
			status?: SceneStatus;
			cardStatus?: CardStatus;
			text?: string;
		}
	): void {
		const elements = replaceElement(this.document.elements, headingElementId, (element) => {
			if (element.type !== 'scene_heading') return element;
			const text = patch.text !== undefined ? patch.text.trim().toUpperCase() : element.text;
			const parsedHeading = patch.text !== undefined ? parseSceneHeading(text) : null;
			return {
				...element,
				text,
				metadata: {
					...element.metadata,
					interiorExterior: parsedHeading?.interiorExterior ?? element.metadata.interiorExterior,
					location: parsedHeading?.location ?? element.metadata.location,
					timeOfDay: parsedHeading?.timeOfDay ?? element.metadata.timeOfDay,
					sceneNumber:
						patch.sceneNumber !== undefined ? patch.sceneNumber : element.metadata.sceneNumber,
					summary: patch.summary !== undefined ? patch.summary : element.metadata.summary,
					keyTakeaways:
						patch.keyTakeaways !== undefined ? patch.keyTakeaways : element.metadata.keyTakeaways,
					cardNotes: patch.cardNotes !== undefined ? patch.cardNotes : element.metadata.cardNotes,
					plannedCharacters:
						patch.plannedCharacters !== undefined
							? patch.plannedCharacters
							: element.metadata.plannedCharacters,
					status: patch.status !== undefined ? patch.status : element.metadata.status,
					cardStatus:
						patch.cardStatus !== undefined ? patch.cardStatus : element.metadata.cardStatus
				}
			};
		});
		this.replaceDocument(buildDocument(this.document, elements), false);
	}

	getSceneNote(sceneId: string): string {
		const scene = findSceneRange(this.document, sceneId);
		if (!scene) return '';
		return (
			scene.elements.find(
				(element) => element.type === 'note' && element.metadata.noteKind === 'general'
			)?.text ?? ''
		);
	}

	updateSceneNote(sceneId: string, body: string, reload = true): void {
		const scene = findSceneRange(this.document, sceneId);
		if (!scene) return;
		const ordered = sortElementsByPosition(this.document.elements);
		const note = scene.elements.find(
			(element) => element.type === 'note' && element.metadata.noteKind === 'general'
		);
		let elements = ordered;
		if (note) {
			elements =
				body.trim().length === 0
					? ordered.filter((element) => element.id !== note.id)
					: replaceElement(ordered, note.id, (element) => ({ ...element, text: body }));
		} else if (body.trim().length > 0) {
			const created = createNote({
				id: generateId(),
				text: body,
				sceneId: scene.id,
				metadata: { noteKind: 'general' }
			});
			elements = [...ordered.slice(0, scene.endIndex), created, ...ordered.slice(scene.endIndex)];
		}
		this.replaceDocument(buildDocument(this.document, elements), reload);
	}

	// Import and export

	exportFountain(): string {
		return serializeToFountain(this.document);
	}

	async exportFdx(): Promise<string> {
		return serializeInterchange('fdx', this.document);
	}

	exportPlainText(): string {
		return serializeToPlainText(this.document);
	}

	exportJson(): string {
		return serializeToJson(this.document);
	}

	/**
	 * Replace the whole screenplay from an interchange file.
	 *
	 * A named snapshot is always taken first, and the import is abandoned if that
	 * snapshot or the preceding save fails: a whole-document replacement is the
	 * one edit a writer cannot undo by typing, so it must never be the only copy.
	 */
	async importInterchange(
		format: InterchangeImportFormat,
		raw: string,
		sourceName: string
	): Promise<InterchangeImportResult> {
		if (this.disposed) return { ok: false, error: 'This screenplay is no longer open.' };

		const parsed = await parseInterchange(format, raw, {
			projectId: this.project.id,
			id: this.document.id,
			title: this.project.title
		});
		if (!parsed.ok) return parsed;

		try {
			await this.createManualSnapshot(safetySnapshotLabel('Before import - ', sourceName));
		} catch (error) {
			logInternalError('interchange-import', error);
			return {
				ok: false,
				error: 'A recovery snapshot could not be saved. The screenplay is unchanged.'
			};
		}
		if (this.saveFailed() || this.disposed) {
			return { ok: false, error: 'Save your current draft before importing another file.' };
		}

		this.applyCanonicalDocument({
			...parsed.document,
			id: this.document.id,
			projectId: this.project.id,
			title: this.project.title,
			createdAt: this.document.createdAt,
			updatedAt: nowIso(),
			revision: this.document.revision + 1
		});
		this.notice = `${INTERCHANGE_FORMAT_LABEL[format]} screenplay imported.`;
		return { ok: true };
	}

	// Snapshots

	async createManualSnapshot(
		label: string,
		revisionColor: RevisionColor | null = null
	): Promise<void> {
		if (this.disposed) return;
		await this.saveNow();
		if (this.saveStatus === 'error' || this.disposed) return;
		const snapshot = await snapshotsRepo.createSnapshot({
			document: scriptDocumentSchema.parse(this.document),
			kind: 'manual',
			label: label.trim(),
			revisionColor
		});
		this.lastSnapshotRevision = snapshot.revision;
		this.notice = 'Named draft saved.';
	}

	async insertSceneDraftPreview(
		preview: DraftScenePreview
	): Promise<InsertSceneDraftSessionResult> {
		if (this.disposed) {
			return { ok: false, error: 'This screenplay is no longer open.' };
		}
		await this.saveNow();
		if (this.saveFailed() || this.disposed) {
			return {
				ok: false,
				error: 'Save the current screenplay before inserting this draft.'
			};
		}

		const before = scriptDocumentSchema.parse(this.document);
		let insertion: ReturnType<typeof insertSceneDraft>;
		try {
			insertion = insertSceneDraft(before, preview.sceneId, preview.bodyElements, {
				expectedRevision: preview.sourceRevision,
				expectedFingerprint: preview.sourceFingerprint
			});
		} catch (error) {
			return {
				ok: false,
				error:
					error instanceof Error ? error.message : 'The scene draft could not be inserted safely.'
			};
		}

		try {
			const snapshot = await snapshotsRepo.createSnapshot({
				document: before,
				kind: 'auto',
				label: null
			});
			this.lastSnapshotRevision = snapshot.revision;
		} catch (error) {
			logInternalError('snapshot-save', error);
			return {
				ok: false,
				error: 'A recovery snapshot could not be saved. The screenplay is unchanged.'
			};
		}

		this.applyCanonicalDocument(insertion.document);
		await this.saveNow();
		if (this.saveFailed()) {
			this.document = before;
			this.lastWordCount = documentWordCount(before);
			this.reloadToken += 1;
			this.changeVersion = this.savedVersion;
			this.saveStatus = 'saved';
			this.saveError = null;
			return {
				ok: false,
				error: 'The draft could not be saved. The previous screenplay was restored.'
			};
		}

		this.notice = 'Draft inserted. Snapshot saved.';
		return {
			ok: true,
			firstElementId: insertion.insertedElementIds[0] ?? null
		};
	}

	async restoreSnapshot(snapshotId: string): Promise<boolean> {
		if (this.disposed) return false;
		const snapshot = await snapshotsRepo.getSnapshot(snapshotId);
		if (!snapshot) {
			this.notice = 'Snapshot could not be found.';
			return false;
		}
		if (snapshot.documentId !== this.document.id || snapshot.projectId !== this.project.id) {
			this.notice = 'That snapshot belongs to a different project.';
			return false;
		}
		await this.saveNow();
		if (this.saveFailed() || this.disposed) {
			this.notice = 'Save your current draft before restoring a snapshot.';
			return false;
		}

		const targetLabel = snapshot.label?.trim() || `revision ${snapshot.revision}`;
		const safetyLabel = safetySnapshotLabel('Before restore: ', targetLabel);
		const safetySnapshot = await snapshotsRepo.createSnapshot({
			document: scriptDocumentSchema.parse(this.document),
			kind: 'manual',
			label: safetyLabel
		});
		this.lastSnapshotRevision = safetySnapshot.revision;
		const restored: ScriptDocument = {
			...snapshot.document,
			id: this.document.id,
			projectId: this.project.id,
			title: this.project.title,
			elements: snapshot.document.elements.map((element) =>
				element.type === 'title_page_field' && element.metadata.field === 'title'
					? { ...element, text: this.project.title }
					: element
			),
			revision: this.document.revision + 1,
			updatedAt: nowIso()
		};
		this.replaceDocument(restored, true);
		await this.saveNow();
		if (this.saveFailed()) {
			this.notice = 'The snapshot was opened, but it could not be saved locally.';
			return false;
		}
		this.notice = 'Named draft restored.';
		return true;
	}

	// Find and replace operates on the canonical document.

	private computeMatches(): SearchMatch[] {
		const query = this.search.query;
		if (query.length === 0) return [];
		const matches: SearchMatch[] = [];
		const needle = this.search.caseSensitive ? query : query.toLowerCase();
		for (const element of [...this.document.elements].sort((a, b) => a.position - b.position)) {
			const haystack = this.search.caseSensitive ? element.text : element.text.toLowerCase();
			let index = haystack.indexOf(needle);
			while (index !== -1) {
				matches.push({ elementId: element.id, start: index, length: query.length });
				index = haystack.indexOf(needle, index + Math.max(1, query.length));
			}
		}
		return matches;
	}

	setSearch(query: string, caseSensitive: boolean): void {
		this.search = { ...this.search, query, caseSensitive, activeIndex: 0 };
		this.revealActiveMatch();
	}

	setReplacement(replacement: string): void {
		this.search = { ...this.search, replacement };
	}

	nextMatch(): void {
		const count = this.searchMatches.length;
		if (count === 0) return;
		this.search = { ...this.search, activeIndex: (this.search.activeIndex + 1) % count };
		this.revealActiveMatch();
	}

	prevMatch(): void {
		const count = this.searchMatches.length;
		if (count === 0) return;
		this.search = { ...this.search, activeIndex: (this.search.activeIndex - 1 + count) % count };
		this.revealActiveMatch();
	}

	private revealActiveMatch(): void {
		const match = this.searchMatches[this.search.activeIndex];
		if (!match) return;
		const element = this.document.elements.find((el) => el.id === match.elementId);
		const sceneId = element?.sceneId;
		if (sceneId) {
			const heading = this.document.elements.find(
				(el) => el.type === 'scene_heading' && (el.sceneId ?? el.id) === sceneId
			);
			if (heading) this.bridge?.scrollToScene(heading.id);
		}
	}

	replaceCurrent(): void {
		const match = this.searchMatches[this.search.activeIndex];
		if (!match) return;
		const elements = replaceElement(this.document.elements, match.elementId, (element) => ({
			...element,
			text:
				element.text.slice(0, match.start) +
				this.search.replacement +
				element.text.slice(match.start + match.length)
		}));
		this.replaceDocument(buildDocument(this.document, elements), true);
	}

	replaceAll(): number {
		const matches = this.searchMatches;
		if (matches.length === 0) return 0;
		const byElement: Record<string, SearchMatch[]> = {};
		for (const match of matches) {
			(byElement[match.elementId] ??= []).push(match);
		}
		let elements = [...this.document.elements];
		for (const [elementId, elementMatches] of Object.entries(byElement)) {
			elements = replaceElement(elements, elementId, (element) => {
				let text = element.text;
				for (const match of [...elementMatches].sort((a, b) => b.start - a.start)) {
					text =
						text.slice(0, match.start) +
						this.search.replacement +
						text.slice(match.start + match.length);
				}
				return { ...element, text };
			});
		}
		this.replaceDocument(buildDocument(this.document, elements), true);
		return matches.length;
	}

	// Writing sessions

	startSession(): void {
		if (this.disposed) return;
		const now = nowIso();
		this.session = {
			id: generateId(),
			projectId: this.project.id,
			startedAt: now,
			endedAt: null,
			activeMs: 0,
			wordsAdded: 0,
			wordsRemoved: 0,
			scenesEdited: 0,
			pageCountStart: this.statistics.pages,
			pageCountEnd: this.statistics.pages
		};
		this.lastActivityAt = Date.now();
		this.currentSessionMs = 0;
		this.sessionScenes = {};
		void this.refreshSessionTotals();
	}

	private trackActivity(next: ScriptDocument): void {
		if (this.disposed) return;
		if (!this.session) this.startSession();
		if (!this.session) return;
		const now = Date.now();
		const elapsed = now - this.lastActivityAt;
		if (elapsed < SESSION_IDLE_MS) this.session.activeMs += elapsed;
		this.lastActivityAt = now;
		this.currentSessionMs = this.session.activeMs;

		const words = documentWordCount(next);
		const delta = words - this.lastWordCount;
		if (delta > 0) this.session.wordsAdded += delta;
		else if (delta < 0) this.session.wordsRemoved += -delta;
		this.lastWordCount = words;

		if (this.selection.sceneId) this.sessionScenes[this.selection.sceneId] = true;
		this.session.scenesEdited = Object.keys(this.sessionScenes).length;
	}

	private async flushSession(): Promise<void> {
		if (this.disposed || !this.session) return;
		await sessionsRepo.saveSession(this.session);
		await this.refreshSessionTotals();
	}

	async endSession(): Promise<void> {
		if (this.disposed) return;
		if (this.session) {
			this.session.endedAt = nowIso();
			await sessionsRepo.saveSession(this.session);
		}
		if (this.saveStatus === 'unsaved' || this.saveTimer) await this.saveNow();
	}

	async refreshSessionTotals(): Promise<void> {
		if (this.disposed) return;
		this.sessionTotals = await sessionsRepo.computeSessionTotals(this.project.id);
	}

	private saveFailed(): boolean {
		return this.saveStatus === 'error';
	}

	/**
	 * Permanently stop this session before deleting its project. Pending timers
	 * are cancelled and any write already in flight is allowed to settle before
	 * this resolves, so a following delete cannot be undone by a late `put()`.
	 * Disposal intentionally discards changes that have not started saving.
	 */
	async dispose(): Promise<void> {
		if (this.disposePromise) return this.disposePromise;
		this.disposed = true;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		if (this.statisticsTimer) {
			clearTimeout(this.statisticsTimer);
			this.statisticsTimer = null;
		}
		this.bridge = null;
		this.session = null;
		const inFlight = this.saveInFlight;
		this.disposePromise = (async () => {
			if (inFlight) await inFlight;
		})();
		return this.disposePromise;
	}

	dismissNotice(): void {
		this.notice = null;
	}
}
