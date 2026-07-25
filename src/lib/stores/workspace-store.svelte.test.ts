import { describe, expect, it } from 'vitest';
import { WorkspaceState } from './workspace-store.svelte';

describe('WorkspaceState Scene Card comfort preferences', () => {
	it('persists Details and navigator disclosure independently', () => {
		const workspace = WorkspaceState.create('project-1', 'cards');

		expect(workspace.toRecord()).toMatchObject({
			cardDetailsOpen: false,
			cardNavigatorOpen: false,
			boundScrollTop: 0,
			cardScrollTop: 0
		});

		workspace.setCardDetailsOpen(true);
		workspace.setCardNavigatorOpen(true);
		workspace.setBoundScrollTop(240.5);
		workspace.setCardScrollTop(480);

		expect(workspace.toRecord()).toMatchObject({
			cardDetailsOpen: true,
			cardNavigatorOpen: true,
			boundScrollTop: 240.5,
			cardScrollTop: 480
		});

		workspace.setBoundScrollTop(-1);
		workspace.setCardScrollTop(Number.POSITIVE_INFINITY);
		expect(workspace.toRecord()).toMatchObject({
			boundScrollTop: 0,
			cardScrollTop: 0
		});

		workspace.stopPersistenceWithoutWrite();
	});
});
