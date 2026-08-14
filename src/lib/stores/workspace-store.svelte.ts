import { workspacesRepo } from '$lib/db';
import type { CardStatus } from '$lib/screenplay';
import type { WritingMode } from '$lib/project/types';
import { nowIso } from '$lib/util/time';
import { logInternalError, storageFailureMessage } from '$lib/util/logging';
import {
	createDefaultWorkspaceRecord,
	type StoryDeckView,
	type WorkspaceRecord,
	type WorkspaceView
} from '$lib/workspace/schema';

export type { WorkspaceView, StoryDeckView } from '$lib/workspace/schema';

const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.5;
const ZOOM_STEP = 0.1;
const WORKSPACE_SAVE_DELAY_MS = 350;

/**
 * Safe, resumable workspace state plus transient chrome state. Only fields
 * emitted by `toRecord()` are persisted; menus, dialogs, focus, hover and drag
 * state intentionally remain ephemeral.
 */
export class WorkspaceState {
	projectId: string;
	writingMode = $state<WritingMode>('bound');
	activeSceneId = $state<string | null>(null);
	activeElementId = $state<string | null>(null);
	cursorOffset = $state(0);
	activeView = $state<WorkspaceView>('script');
	inspectorOpen = $state(false);
	zoom = $state(1);
	cardSegments = $state<Record<string, string[]>>({});
	cardStatusFilter = $state<CardStatus | null>(null);
	cardDetailsOpen = $state(false);
	cardNavigatorOpen = $state(false);
	boundScrollTop = $state(0);
	cardScrollTop = $state(0);
	collapsedSceneIds = $state<string[]>([]);
	sidecarOpen = $state(true);
	deckView = $state<StoryDeckView | null>(null);
	activeBranchId = $state<string | null>(null);
	lastPersistedAt = $state<string | null>(null);
	persistenceError = $state<string | null>(null);

	// Transient state: never serialized.
	navDrawerOpen = $state(false);
	focusMode = $state(false);
	typewriter = $state(false);
	findOpen = $state(false);
	settingsOpen = $state(false);
	/**
	 * Lifted out of the toolbar so the command palette can open it too.
	 *
	 * A command that cannot reach the thing it names would be a dead entry, and
	 * the palette's rule is that everything in it runs something real.
	 */
	translateOpen = $state(false);
	createOpen = $state(false);
	shortcutsOpen = $state(false);
	previewOpen = $state(false);

	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private saveInFlight: Promise<void> | null = null;
	private changeVersion = 0;
	private savedVersion = 0;
	private disposed = false;

	constructor(record: WorkspaceRecord) {
		this.projectId = record.projectId;
		this.writingMode = record.writingMode;
		this.activeSceneId = record.activeSceneId;
		this.activeElementId = record.activeElementId;
		this.cursorOffset = record.cursorOffset;
		this.activeView = record.activeView;
		this.inspectorOpen = record.inspectorOpen;
		this.zoom = record.zoom;
		this.cardSegments = { ...record.cardSegments };
		this.cardStatusFilter = record.cardStatusFilter;
		this.cardDetailsOpen = record.cardDetailsOpen;
		this.cardNavigatorOpen = record.cardNavigatorOpen;
		this.boundScrollTop = record.boundScrollTop;
		this.cardScrollTop = record.cardScrollTop;
		this.collapsedSceneIds = [...record.collapsedSceneIds];
		this.sidecarOpen = record.sidecarOpen;
		this.deckView = record.deckView;
		this.activeBranchId = record.activeBranchId;
		this.lastPersistedAt = record.updatedAt;
	}

	static create(projectId: string, writingMode: WritingMode = 'bound'): WorkspaceState {
		return new WorkspaceState(createDefaultWorkspaceRecord(projectId, writingMode));
	}

	toRecord(at = nowIso()): WorkspaceRecord {
		return {
			projectId: this.projectId,
			schemaVersion: 1,
			writingMode: this.writingMode,
			activeSceneId: this.activeSceneId,
			activeElementId: this.activeElementId,
			cursorOffset: this.cursorOffset,
			zoom: this.zoom,
			inspectorOpen: this.inspectorOpen,
			activeView: this.activeView,
			cardSegments: { ...this.cardSegments },
			cardStatusFilter: this.cardStatusFilter,
			cardDetailsOpen: this.cardDetailsOpen,
			cardNavigatorOpen: this.cardNavigatorOpen,
			boundScrollTop: this.boundScrollTop,
			cardScrollTop: this.cardScrollTop,
			collapsedSceneIds: [...this.collapsedSceneIds],
			sidecarOpen: this.sidecarOpen,
			deckView: this.deckView,
			activeBranchId: this.activeBranchId,
			updatedAt: at
		};
	}

	private schedulePersist(): void {
		if (this.disposed) return;
		this.changeVersion += 1;
		if (this.saveTimer) clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => void this.persistNow(), WORKSPACE_SAVE_DELAY_MS);
	}

	async persistNow(): Promise<void> {
		if (this.disposed) return;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		if (this.saveInFlight) {
			await this.saveInFlight;
			if (!this.disposed && !this.persistenceError && this.savedVersion < this.changeVersion) {
				await this.persistNow();
			}
			return;
		}
		const version = this.changeVersion;
		const record = this.toRecord();
		this.persistenceError = null;
		this.saveInFlight = workspacesRepo
			.saveWorkspace(record)
			.then(() => {
				if (!this.disposed) {
					this.savedVersion = Math.max(this.savedVersion, version);
					this.lastPersistedAt = record.updatedAt;
				}
			})
			.catch((error: unknown) => {
				if (!this.disposed) {
					logInternalError('workspace-save', error);
					this.persistenceError = storageFailureMessage(
						error,
						'Workspace position could not be saved locally. Retry Save Now.'
					);
				}
			});
		await this.saveInFlight;
		this.saveInFlight = null;
		if (!this.disposed && !this.persistenceError && this.savedVersion < this.changeVersion) {
			await this.persistNow();
		}
	}

	async dispose(): Promise<void> {
		if (this.disposed) return;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		await this.persistNow();
		this.disposed = true;
	}

	/**
	 * Stop future workspace writes after an atomic replacement has already
	 * installed a different saved workspace for this project.
	 */
	stopPersistenceWithoutWrite(): void {
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		this.disposed = true;
	}

	setWritingMode(mode: WritingMode): void {
		if (this.writingMode === mode) return;
		this.writingMode = mode;
		this.schedulePersist();
	}

	setActiveScene(sceneId: string | null): void {
		if (this.activeSceneId === sceneId) return;
		this.activeSceneId = sceneId;
		this.schedulePersist();
	}

	captureCursor(elementId: string | null, offset: number, sceneId: string | null): void {
		const normalizedOffset = Math.max(0, Math.floor(offset));
		if (
			this.activeElementId === elementId &&
			this.cursorOffset === normalizedOffset &&
			this.activeSceneId === sceneId
		) {
			return;
		}
		this.activeElementId = elementId;
		this.cursorOffset = normalizedOffset;
		this.activeSceneId = sceneId;
		this.schedulePersist();
	}

	setCardStatusFilter(status: CardStatus | null): void {
		this.cardStatusFilter = status;
		this.schedulePersist();
	}

	setCardDetailsOpen(open: boolean): void {
		if (this.cardDetailsOpen === open) return;
		this.cardDetailsOpen = open;
		this.schedulePersist();
	}

	setCardNavigatorOpen(open: boolean): void {
		if (this.cardNavigatorOpen === open) return;
		this.cardNavigatorOpen = open;
		this.schedulePersist();
	}

	setBoundScrollTop(scrollTop: number): void {
		const next = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
		if (this.boundScrollTop === next) return;
		this.boundScrollTop = next;
		this.schedulePersist();
	}

	setCardScrollTop(scrollTop: number): void {
		const next = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
		if (this.cardScrollTop === next) return;
		this.cardScrollTop = next;
		this.schedulePersist();
	}

	setSceneCollapsed(sceneId: string, collapsed: boolean): void {
		if (collapsed) {
			if (!this.collapsedSceneIds.includes(sceneId)) {
				this.collapsedSceneIds = [...this.collapsedSceneIds, sceneId];
			}
		} else {
			this.collapsedSceneIds = this.collapsedSceneIds.filter((id) => id !== sceneId);
		}
		this.schedulePersist();
	}

	addCardSegment(sceneId: string, startElementId: string): void {
		const starts = this.cardSegments[sceneId] ?? [];
		if (starts.includes(startElementId)) return;
		this.cardSegments = { ...this.cardSegments, [sceneId]: [...starts, startElementId] };
		this.schedulePersist();
	}

	setCardSegments(sceneId: string, startElementIds: readonly string[]): void {
		const starts = startElementIds.filter(
			(elementId, index, values) => values.indexOf(elementId) === index
		);
		const next = { ...this.cardSegments };
		if (starts.length > 0) next[sceneId] = starts;
		else delete next[sceneId];
		this.cardSegments = next;
		this.schedulePersist();
	}

	removeCardSegment(sceneId: string, startElementId: string): void {
		const starts = (this.cardSegments[sceneId] ?? []).filter((id) => id !== startElementId);
		const next = { ...this.cardSegments };
		if (starts.length > 0) next[sceneId] = starts;
		else delete next[sceneId];
		this.cardSegments = next;
		this.schedulePersist();
	}

	removeSceneState(sceneId: string): void {
		const next = { ...this.cardSegments };
		delete next[sceneId];
		this.cardSegments = next;
		this.collapsedSceneIds = this.collapsedSceneIds.filter((id) => id !== sceneId);
		if (this.activeSceneId === sceneId) this.activeSceneId = null;
		this.schedulePersist();
	}

	selectView(view: WorkspaceView): void {
		this.activeView = view;
		this.inspectorOpen = view !== 'script';
		this.navDrawerOpen = false;
		this.schedulePersist();
	}

	toggleInspector(): void {
		this.inspectorOpen = !this.inspectorOpen;
		if (this.inspectorOpen && this.activeView === 'script') this.activeView = 'outline';
		this.schedulePersist();
	}

	closeInspector(): void {
		this.inspectorOpen = false;
		this.activeView = 'script';
		this.schedulePersist();
	}

	/**
	 * Show the outline beside the screenplay, or put it away.
	 *
	 * A toggle rather than a "show", because the writer reaches for the same key
	 * both times. Pressing it while a different panel is open brings the outline
	 * forward instead of closing the panel: the key means "I want the outline",
	 * and closing something else would be answering a question nobody asked.
	 */
	toggleOutline(): void {
		if (this.inspectorOpen && this.activeView === 'outline') {
			this.closeInspector();
			return;
		}
		this.selectView('outline');
	}

	/**
	 * Show or hide the contextual sidecar.
	 *
	 * Independent of the inspector, because they answer different questions. The
	 * inspector is where the writer went looking for something; the sidecar is
	 * what the screenplay is telling them about where the cursor already is.
	 */
	toggleSidecar(): void {
		this.sidecarOpen = !this.sidecarOpen;
		this.schedulePersist();
	}

	/**
	 * Open a wide story surface over the page, or put it away.
	 *
	 * Asking for the deck that is already open closes it, so the same command
	 * both opens and returns to the script. The editor is never unmounted - it is
	 * covered - so the caret, the scroll position and the undo stack survive a
	 * trip to the graph and back.
	 */
	openDeck(view: StoryDeckView): void {
		this.deckView = this.deckView === view ? null : view;
		this.navDrawerOpen = false;
		this.schedulePersist();
	}

	closeDeck(): void {
		if (this.deckView === null) return;
		this.deckView = null;
		this.schedulePersist();
	}

	setActiveBranch(branchId: string | null): void {
		if (this.activeBranchId === branchId) return;
		this.activeBranchId = branchId;
		this.schedulePersist();
	}

	openNav(): void {
		this.navDrawerOpen = true;
	}

	closeNav(): void {
		this.navDrawerOpen = false;
	}

	toggleFocus(): void {
		this.focusMode = !this.focusMode;
	}

	/**
	 * Typewriter mode is independent of focus mode on purpose.
	 *
	 * They solve different problems and a writer may want either, both or
	 * neither: focus mode takes the room away, typewriter mode moves the page so
	 * the writing line stays under the writer's eyes.
	 */
	toggleTypewriter(): void {
		this.typewriter = !this.typewriter;
	}

	openFind(): void {
		this.findOpen = true;
	}

	closeFind(): void {
		this.findOpen = false;
	}

	toggleFind(): void {
		this.findOpen = !this.findOpen;
	}

	openTranslate(): void {
		this.translateOpen = true;
	}

	closeTranslate(): void {
		this.translateOpen = false;
	}

	openSettings(): void {
		this.settingsOpen = true;
	}

	closeSettings(): void {
		this.settingsOpen = false;
	}

	openCreate(): void {
		this.createOpen = true;
	}

	closeCreate(): void {
		this.createOpen = false;
	}

	toggleShortcuts(): void {
		this.shortcutsOpen = !this.shortcutsOpen;
	}

	openPreview(): void {
		this.previewOpen = true;
	}

	closePreview(): void {
		this.previewOpen = false;
	}

	zoomIn(): void {
		this.zoom = Math.min(ZOOM_MAX, Math.round((this.zoom + ZOOM_STEP) * 100) / 100);
		this.schedulePersist();
	}

	zoomOut(): void {
		this.zoom = Math.max(ZOOM_MIN, Math.round((this.zoom - ZOOM_STEP) * 100) / 100);
		this.schedulePersist();
	}

	resetZoom(): void {
		this.zoom = 1;
		this.schedulePersist();
	}

	get zoomPercent(): number {
		return Math.round(this.zoom * 100);
	}
}
