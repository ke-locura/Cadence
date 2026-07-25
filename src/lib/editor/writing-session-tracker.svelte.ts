/**
 * Owns writing-session tracking: how long the writer was actually active, how
 * many words moved, and which scenes they touched.
 *
 * This is deliberately separate from autosave and revision history. A session is
 * analytics about the writer, not screenplay data, so a failure here must never
 * be able to block or corrupt a save.
 */
import { sessionsRepo, type WritingSession } from '$lib/db';
import { documentWordCount, type ScriptDocument } from '$lib/screenplay';
import { generateId } from '$lib/util/id';
import { nowIso } from '$lib/util/time';

/**
 * A gap longer than this counts as the writer stepping away, so it is not
 * added to active time.
 */
const SESSION_IDLE_MS = 60_000;

export interface SessionTotals {
	totalActiveMs: number;
	todayActiveMs: number;
	wordsAddedToday: number;
	pagesAddedToday: number;
}

export class WritingSessionTracker {
	totals = $state<SessionTotals>({
		totalActiveMs: 0,
		todayActiveMs: 0,
		wordsAddedToday: 0,
		pagesAddedToday: 0
	});
	currentSessionMs = $state(0);

	private readonly projectId: string;
	private session: WritingSession | null = null;
	private lastWordCount: number;
	private lastActivityAt = 0;
	// A plain record rather than a Set: this is not reactive state, and Svelte's
	// reactivity lint rejects mutable built-in collections in `.svelte.ts` files.
	private scenesTouched: Record<string, true> = {};

	constructor(projectId: string, document: ScriptDocument) {
		this.projectId = projectId;
		this.lastWordCount = documentWordCount(document);
	}

	start(pageCount: number): void {
		this.session = {
			id: generateId(),
			projectId: this.projectId,
			startedAt: nowIso(),
			endedAt: null,
			activeMs: 0,
			wordsAdded: 0,
			wordsRemoved: 0,
			scenesEdited: 0,
			pageCountStart: pageCount,
			pageCountEnd: pageCount
		};
		this.lastActivityAt = Date.now();
		this.currentSessionMs = 0;
		this.scenesTouched = {};
		void this.refreshTotals();
	}

	/**
	 * Re-baseline the word count without recording a delta. Used when the whole
	 * document is replaced (import, restore, undo of a failed insert) so a
	 * wholesale swap is not reported as the writer typing thousands of words.
	 */
	resetWordBaseline(document: ScriptDocument): void {
		this.lastWordCount = documentWordCount(document);
	}

	/** Record one edit against the active session, starting one if needed. */
	track(document: ScriptDocument, activeSceneId: string | null, pageCount: number): void {
		if (!this.session) this.start(pageCount);
		const session = this.session;
		if (!session) return;

		const now = Date.now();
		const elapsed = now - this.lastActivityAt;
		if (elapsed < SESSION_IDLE_MS) session.activeMs += elapsed;
		this.lastActivityAt = now;
		this.currentSessionMs = session.activeMs;

		const words = documentWordCount(document);
		const delta = words - this.lastWordCount;
		if (delta > 0) session.wordsAdded += delta;
		else if (delta < 0) session.wordsRemoved += -delta;
		this.lastWordCount = words;

		if (activeSceneId) this.scenesTouched[activeSceneId] = true;
		session.scenesEdited = Object.keys(this.scenesTouched).length;
	}

	/** Record the page count a save observed, so session stats match the document. */
	recordPageCount(pages: number): void {
		if (this.session) this.session.pageCountEnd = pages;
	}

	/** Persist the in-progress session. Safe to call when no session is open. */
	async flush(): Promise<void> {
		if (!this.session) return;
		await sessionsRepo.saveSession(this.session);
		await this.refreshTotals();
	}

	/** Close the session and persist it. */
	async end(): Promise<void> {
		if (!this.session) return;
		this.session.endedAt = nowIso();
		await sessionsRepo.saveSession(this.session);
	}

	async refreshTotals(): Promise<void> {
		this.totals = await sessionsRepo.computeSessionTotals(this.projectId);
	}

	/** Detach from the open session without persisting further writes. */
	stop(): void {
		this.session = null;
	}
}
