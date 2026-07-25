import { describe, expect, it } from 'vitest';
import { createAction, createSceneHeading, createScriptDocument } from '$lib/screenplay';
import {
	clampWorkspaceRecord,
	createDefaultWorkspaceRecord,
	workspaceRecordSchema
} from './schema';

describe('workspace records', () => {
	it('creates screenplay-safe defaults', () => {
		const record = createDefaultWorkspaceRecord('project-1', 'cards', '2026-01-01T00:00:00.000Z');
		expect(record.writingMode).toBe('cards');
		expect(record.zoom).toBe(1);
		expect(record.cardSegments).toEqual({});
		expect(record.cardDetailsOpen).toBe(false);
		expect(record.cardNavigatorOpen).toBe(false);
		expect(record.boundScrollTop).toBe(0);
		expect(record.cardScrollTop).toBe(0);
		expect(workspaceRecordSchema.parse(record)).toEqual(record);
	});

	it('defaults missing Scene Card comfort preferences for older workspace records', () => {
		const record = createDefaultWorkspaceRecord('project-1', 'cards', '2026-01-01T00:00:00.000Z');
		const legacy = { ...record } as Partial<typeof record>;
		delete legacy.cardDetailsOpen;
		delete legacy.cardNavigatorOpen;
		delete legacy.boundScrollTop;
		delete legacy.cardScrollTop;

		expect(workspaceRecordSchema.parse(legacy)).toMatchObject({
			cardDetailsOpen: false,
			cardNavigatorOpen: false,
			boundScrollTop: 0,
			cardScrollTop: 0
		});
	});

	it('clamps stale scene, cursor, segment, and collapsed references', () => {
		const document = createScriptDocument({
			projectId: 'project-1',
			elements: [
				createSceneHeading({ id: 'heading-1', sceneId: 'scene-1', position: 0 }),
				createAction({ id: 'action-1', sceneId: 'scene-1', position: 1, text: 'Short.' })
			]
		});
		const clamped = clampWorkspaceRecord(
			{
				...createDefaultWorkspaceRecord('project-1', 'cards'),
				activeSceneId: 'missing-scene',
				activeElementId: 'missing-element',
				cursorOffset: 999,
				cardSegments: { 'scene-1': ['action-1', 'missing', 'action-1'], missing: ['action-1'] },
				collapsedSceneIds: ['scene-1', 'missing', 'scene-1']
			},
			document
		);
		expect(clamped.activeSceneId).toBe('scene-1');
		expect(clamped.activeElementId).toBe('heading-1');
		expect(clamped.cursorOffset).toBe(0);
		expect(clamped.cardSegments).toEqual({ 'scene-1': ['action-1'] });
		expect(clamped.collapsedSceneIds).toEqual(['scene-1']);
	});
});
