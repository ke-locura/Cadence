export type CadenceOperation =
	| 'autosave'
	| 'workspace-save'
	| 'note-save'
	| 'snapshot-save'
	| 'session-save'
	| 'pagination'
	| 'dashboard-load'
	| 'fountain-export'
	| 'fdx-export'
	| 'pdf-export'
	| 'interchange-import'
	| 'project-duplicate'
	| 'project-delete'
	| 'project-lifecycle'
	| 'project-translate'
	| 'project-file-export'
	| 'project-file-import'
	// The filmography route logs under this name in the bundle, verbatim.
	| 'filmography'
	// Required by the recovered craft singleton, which calls
	// `logInternalError('craft-state-save', error)` verbatim in the bundle. The
	// member is therefore recovered evidence of the newer generation's union
	// rather than a name invented here.
	| 'craft-state-save';

function errorName(error: unknown): string {
	return error instanceof Error ? error.name || 'Error' : 'UnknownError';
}

/** Log operation metadata only; never include screenplay text, file bytes, or raw messages. */
export function logInternalError(operation: CadenceOperation, error: unknown): void {
	console.error('[Cadence operation failed]', {
		operation,
		errorName: errorName(error)
	});
}

export function storageFailureMessage(error: unknown, fallback: string): string {
	const name = errorName(error);
	if (name === 'QuotaExceededError') {
		return 'Local storage is full. Export a .cadence project file, free some browser storage, then retry.';
	}
	if (name === 'InvalidStateError' || name === 'NotFoundError' || name === 'SecurityError') {
		return 'Local storage is unavailable. Keep this tab open, export a .cadence project file, and retry.';
	}
	return fallback;
}
