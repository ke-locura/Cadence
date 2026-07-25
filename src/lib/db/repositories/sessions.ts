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
