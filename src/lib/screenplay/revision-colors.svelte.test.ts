import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, snapshotsRepo } from '$lib/db';
import { createAction, createScriptDocument } from '$lib/screenplay';

beforeEach(async () => {
	await getDb().snapshots.clear();
});

describe('named draft persistence', () => {
	it('stores, renames, recolors, and deletes a named draft', async () => {
		const document = createScriptDocument({
			elements: [createAction({ id: 'action-1', position: 0, text: 'A deliberate draft.' })]
		});
		const created = await snapshotsRepo.createSnapshot({
			document,
			kind: 'manual',
			label: '  First table read  ',
			revisionColor: 'blue'
		});

		expect(created.label).toBe('First table read');
		expect(created.revisionColor).toBe('blue');

		const renamed = await snapshotsRepo.renameSnapshot(created.id, {
			label: 'Director notes',
			revisionColor: 'pink'
		});
		expect(renamed.label).toBe('Director notes');
		expect(renamed.revisionColor).toBe('pink');
		expect((await snapshotsRepo.getSnapshot(created.id))?.label).toBe('Director notes');

		await snapshotsRepo.deleteSnapshot(created.id);
		expect(await snapshotsRepo.getSnapshot(created.id)).toBeUndefined();
	});

	it('requires manual names and keeps colors off automatic recovery snapshots', async () => {
		const document = createScriptDocument();

		await expect(
			snapshotsRepo.createSnapshot({ document, kind: 'manual', label: '   ' })
		).rejects.toThrow('Name this draft before saving.');
		await expect(
			snapshotsRepo.createSnapshot({ document, kind: 'auto', revisionColor: 'green' })
		).rejects.toThrow('Automatic recovery snapshots cannot have a revision color.');
		expect(await getDb().snapshots.count()).toBe(0);
	});

	it('does not allow an automatic recovery snapshot to be renamed', async () => {
		const snapshot = await snapshotsRepo.createSnapshot({
			document: createScriptDocument(),
			kind: 'auto'
		});

		await expect(
			snapshotsRepo.renameSnapshot(snapshot.id, { label: 'Not a draft' })
		).rejects.toThrow('Automatic recovery snapshots cannot be renamed.');
	});
});
