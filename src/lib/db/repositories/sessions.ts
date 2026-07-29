import { getDb, writingSessionSchema, type WritingSession } from '../cadence-db';

export async function saveSession(session: WritingSession): Promise<void> {
	await getDb().sessions.put(writingSessionSchema.parse(session));
}

export async function getSession(id: string): Promise<WritingSession | undefined> {
	const session = await getDb().sessions.get(id);
	return session ? writingSessionSchema.parse(session) : undefined;
}

export async function listSessions(projectId: string): Promise<WritingSession[]> {
	const sessions = (await getDb().sessions.where('projectId').equals(projectId).toArray()).map(
		(session) => writingSessionSchema.parse(session)
	);
	return sessions.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export interface SessionTotals {
	totalActiveMs: number;
	todayActiveMs: number;
	wordsAddedToday: number;
	pagesAddedToday: number;
}

function isSameDay(iso: string, reference: Date): boolean {
	const date = new Date(iso);
	return (
		date.getFullYear() === reference.getFullYear() &&
		date.getMonth() === reference.getMonth() &&
		date.getDate() === reference.getDate()
	);
}

export interface WritingPulse {
	/** Words added across every project today. */
	wordsToday: number;
	/** Active writing time across every project today, in milliseconds. */
	activeMsToday: number;
	/**
	 * Consecutive calendar days with real writing, counting back from today.
	 * A quiet today does not break the streak until the day is actually over,
	 * so the count starts from yesterday when today is still blank.
	 */
	streakDays: number;
}

function dayKey(date: Date): string {
	return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/**
 * The whole desk's writing rhythm, across every project. Derived entirely
 * from recorded sessions: no session rows, no invented numbers.
 */
export async function computeWritingPulse(now = new Date()): Promise<WritingPulse> {
	const sessions = (await getDb().sessions.toArray()).flatMap((session) => {
		const parsed = writingSessionSchema.safeParse(session);
		return parsed.success ? [parsed.data] : [];
	});

	const activeDays = new Set<string>();
	let wordsToday = 0;
	let activeMsToday = 0;

	for (const session of sessions) {
		const wrote = session.wordsAdded > 0 || session.activeMs > 0;
		if (!wrote) continue;
		const started = new Date(session.startedAt);
		activeDays.add(dayKey(started));
		if (isSameDay(session.startedAt, now)) {
			wordsToday += session.wordsAdded;
			activeMsToday += session.activeMs;
		}
	}

	let streakDays = 0;
	const cursor = new Date(now);
	if (!activeDays.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
	while (activeDays.has(dayKey(cursor))) {
		streakDays += 1;
		cursor.setDate(cursor.getDate() - 1);
	}

	return { wordsToday, activeMsToday, streakDays };
}

/** Aggregate session figures for the statistics panel. */
export async function computeSessionTotals(
	projectId: string,
	now = new Date()
): Promise<SessionTotals> {
	const sessions = await listSessions(projectId);
	let totalActiveMs = 0;
	let todayActiveMs = 0;
	let wordsAddedToday = 0;
	let pagesAddedToday = 0;
	for (const session of sessions) {
		totalActiveMs += session.activeMs;
		if (isSameDay(session.startedAt, now)) {
			todayActiveMs += session.activeMs;
			wordsAddedToday += session.wordsAdded;
			pagesAddedToday += Math.max(0, session.pageCountEnd - session.pageCountStart);
		}
	}
	return { totalActiveMs, todayActiveMs, wordsAddedToday, pagesAddedToday };
}
