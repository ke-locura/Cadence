import { CADENCE_FORMAT_VERSION } from './constants';
import { CadenceFileError } from './errors';
import type { CadenceArchiveBundleInput } from './schemas';
import { validateCadenceBundle, type CadenceValidationResult } from './validate';

export interface RawCadenceArchiveBundle {
	manifest: unknown;
	screenplay: unknown;
	entities: unknown;
	workspace: unknown;
	history: unknown;
}

export type CadenceFormatMigration = (input: RawCadenceArchiveBundle) => CadenceValidationResult;

/**
 * A real version dispatch exists from v1 onward. Future formats add a new,
 * deterministic reader here; the archive loader never guesses at new data.
 */
export const CADENCE_FORMAT_MIGRATIONS: ReadonlyMap<number, CadenceFormatMigration> = new Map([
	[1, (input: RawCadenceArchiveBundle) => validateCadenceBundle(input as CadenceArchiveBundleInput)]
]);

export function migrateCadenceBundle(
	input: RawCadenceArchiveBundle,
	formatVersion: number
): CadenceValidationResult {
	if (!Number.isInteger(formatVersion) || formatVersion < 1) {
		throw new CadenceFileError(
			'unsupported_version',
			'This Cadence project uses an unsupported file-format version.'
		);
	}
	if (formatVersion > CADENCE_FORMAT_VERSION) {
		throw new CadenceFileError(
			'unsupported_version',
			'This project was created by a newer version of Cadence.'
		);
	}
	const migration = CADENCE_FORMAT_MIGRATIONS.get(formatVersion);
	if (!migration) {
		throw new CadenceFileError(
			'unsupported_version',
			'This Cadence project uses an unsupported file-format version.'
		);
	}
	return migration(input);
}
