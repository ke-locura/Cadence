import { describe, expect, it } from 'vitest';
import { CadenceFileError } from './errors';
import { createCadenceTestBundle } from './test-utils';
import { validateCadenceBundle } from './validate';

function expectBroken(mutator: (bundle: ReturnType<typeof createCadenceTestBundle>) => void): void {
	const bundle = createCadenceTestBundle();
	mutator(bundle);
	try {
		validateCadenceBundle(bundle);
		expect.unreachable('Expected broken project references to fail');
	} catch (error) {
		expect(error).toBeInstanceOf(CadenceFileError);
		expect((error as CadenceFileError).code).toBe('broken_reference');
	}
}

describe('Cadence cross-file validation', () => {
	it('rejects mismatched screenplay, note, history, character and comment references', () => {
		expectBroken((bundle) => {
			bundle.screenplay.projectId = 'another-project';
		});
		expectBroken((bundle) => {
			bundle.entities.projectNote!.projectId = 'another-project';
		});
		expectBroken((bundle) => {
			bundle.history.snapshots[0].documentId = 'another-document';
		});
		expectBroken((bundle) => {
			bundle.entities.characters[0].relationships[0].characterId = 'missing-character';
		});
		expectBroken((bundle) => {
			bundle.entities.comments[1].parentId = 'missing-comment';
		});
	});

	it('rejects a parent cycle even when every referenced comment exists', () => {
		expectBroken((bundle) => {
			const root = bundle.entities.comments[0];
			const reply = bundle.entities.comments[1];
			root.parentId = reply.id;
			root.threadId = reply.threadId;
		});
	});
});
