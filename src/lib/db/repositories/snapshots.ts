import { getDb, type Snapshot, type SnapshotKind } from '../cadence-db';
import {
	computeDocumentStatistics,
	scriptDocumentSchema,
	type ScriptDocument
} from '$lib/screenplay';
import {
	namedDraftNameSchema,
	parseOptionalRevisionColor,
	type RevisionColor
} from '$lib/screenplay/revision-colors';

function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `snap-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

export interface CreateSnapshotInput {
	document: ScriptDocument;
	kind: SnapshotKind;
	label?: string | null;
	revisionColor?: RevisionColor | null;
}

export async function createSnapshot(input: CreateSnapshotInput): Promise<Snapshot> {
	// Snapshot callers can hand us reactive editor state. Parse at the storage
	// boundary so IndexedDB always receives a validated, plain, detached copy.
	const document = scriptDocumentSchema.parse(input.document);
	const stats = computeDocumentStatistics(document);
	const label = input.kind === 'manual' ? namedDraftNameSchema.parse(input.label ?? '') : null;
	const revisionColor = parseOptionalRevisionColor(input.revisionColor);
	if (input.kind === 'auto' && revisionColor !== null) {
		throw new Error('Automatic recovery snapshots cannot have a revision color.');
	}
	const db = getDb();
	let snapshot: Snapshot | undefined;
	await db.transaction('rw', db.snapshots, async () => {
		const existing = await db.snapshots.where('documentId').equals(document.id).toArray();
		const latestCreatedAt = existing.reduce((latest, item) => {
			const timestamp = Date.parse(item.createdAt);
			return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
		}, 0);
		const createdAt = new Date(Math.max(Date.now(), latestCreatedAt + 1)).toISOString();
		snapshot = {
			id: generateId(),
			documentId: document.id,
			projectId: document.projectId,
			revision: document.revision,
			kind: input.kind,
			label,
			revisionColor,
			createdAt,
			wordCount: stats.totalWords,
			pageCount: stats.pages,
			document
		};
		// Snapshot creation is append-only. A generated-ID collision must fail
		// instead of replacing an existing recovery copy.
		await db.snapshots.add(snapshot);
	});
	if (!snapshot) throw new Error('Snapshot could not be saved.');
	return snapshot;
}

export async function listSnapshots(documentId: string): Promise<Snapshot[]> {
	const snapshots = await getDb().snapshots.where('documentId').equals(documentId).toArray();
	return snapshots.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function getSnapshot(id: string): Promise<Snapshot | undefined> {
	return getDb().snapshots.get(id);
}

export interface RenameSnapshotInput {
	label: string;
	revisionColor?: RevisionColor | null;
}

/** Rename a deliberate draft and optionally update its revision-page color. */
export async function renameSnapshot(id: string, input: RenameSnapshotInput): Promise<Snapshot> {
	const snapshot = await getSnapshot(id);
	if (!snapshot) throw new Error('Named draft could not be found.');
	if (snapshot.kind !== 'manual') {
		throw new Error('Automatic recovery snapshots cannot be renamed.');
	}

	const updated: Snapshot = {
		...snapshot,
		label: namedDraftNameSchema.parse(input.label),
		revisionColor:
			input.revisionColor === undefined
				? (snapshot.revisionColor ?? null)
				: parseOptionalRevisionColor(input.revisionColor)
	};
	await getDb().snapshots.put(updated);
	return updated;
}

export async function deleteSnapshot(id: string): Promise<void> {
	await getDb().snapshots.delete(id);
}

/** Most recent snapshot for a document, used to gate automatic snapshots. */
export async function latestSnapshot(documentId: string): Promise<Snapshot | undefined> {
	const snapshots = await listSnapshots(documentId);
	return snapshots[0];
}
