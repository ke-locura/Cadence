import { describe, expect, it } from 'vitest';
import { CadenceFileError } from './errors';
import { migrateCadenceBundle, type RawCadenceArchiveBundle } from './migrations';
import { createCadenceTestBundle } from './test-utils';

function rawBundle(): RawCadenceArchiveBundle {
	const bundle = createCadenceTestBundle();
	return {
		manifest: bundle.manifest,
		screenplay: bundle.screenplay,
		entities: bundle.entities,
		workspace: bundle.workspace,
		history: bundle.history
	};
}

describe('Cadence project migrations', () => {
	it('uses the deterministic v1 registry without mutating imported values', () => {
		const raw = rawBundle();
		const before = structuredClone(raw);
		const first = migrateCadenceBundle(raw, 1);
		const second = migrateCadenceBundle(raw, 1);

		expect(first).toEqual(second);
		expect(raw).toEqual(before);
		expect(first.bundle.manifest.formatVersion).toBe(1);
	});

	it('rejects unknown older and future versions instead of guessing', () => {
		for (const version of [0, 2]) {
			try {
				migrateCadenceBundle(rawBundle(), version);
				expect.unreachable(`Expected version ${version} to fail`);
			} catch (error) {
				expect(error).toBeInstanceOf(CadenceFileError);
				expect((error as CadenceFileError).code).toBe('unsupported_version');
			}
		}
	});
});
