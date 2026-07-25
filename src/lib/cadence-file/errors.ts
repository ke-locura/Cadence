export type CadenceFileErrorCode =
	| 'invalid_archive'
	| 'archive_too_large'
	| 'unsafe_path'
	| 'duplicate_entry'
	| 'missing_entry'
	| 'unexpected_entry'
	| 'malformed_utf8'
	| 'malformed_json'
	| 'invalid_manifest'
	| 'wrong_project_type'
	| 'unsupported_version'
	| 'invalid_data'
	| 'broken_reference';

export class CadenceFileError extends Error {
	readonly code: CadenceFileErrorCode;
	readonly detail?: string;

	constructor(code: CadenceFileErrorCode, message: string, detail?: string) {
		super(message);
		this.name = 'CadenceFileError';
		this.code = code;
		this.detail = detail;
	}
}

export function asCadenceFileError(error: unknown): CadenceFileError {
	if (error instanceof CadenceFileError) return error;
	return new CadenceFileError(
		'invalid_archive',
		'The file is not a valid Cadence project.',
		error instanceof Error ? error.message : undefined
	);
}
