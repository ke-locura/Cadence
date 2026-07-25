export const CADENCE_PROJECT_FORMAT = 'cadence-project' as const;
export const CADENCE_PROJECT_TYPE = 'screenplay' as const;
export const CADENCE_FORMAT_VERSION = 1 as const;
export const CADENCE_PROJECT_EXTENSION = '.cadence' as const;
export const CADENCE_PROJECT_MIME = 'application/x-cadence-project' as const;

export const CADENCE_ARCHIVE_ENTRIES = [
	'manifest.json',
	'screenplay.json',
	'entities.json',
	'workspace.json',
	'history.json'
] as const;

export type CadenceArchiveEntryName = (typeof CADENCE_ARCHIVE_ENTRIES)[number];

export const CADENCE_ARCHIVE_LIMITS = {
	compressedBytes: 32 * 1024 * 1024,
	entryCount: 32,
	totalUncompressedBytes: 96 * 1024 * 1024,
	entryBytes: {
		'manifest.json': 64 * 1024,
		'screenplay.json': 24 * 1024 * 1024,
		'entities.json': 16 * 1024 * 1024,
		'workspace.json': 512 * 1024,
		'history.json': 64 * 1024 * 1024
	} satisfies Record<CadenceArchiveEntryName, number>,
	idLength: 160,
	applicationVersionLength: 64,
	elementTextLength: 1024 * 1024,
	elementCount: 100_000,
	characterCount: 10_000,
	locationCount: 10_000,
	commentCount: 20_000,
	snapshotCount: 200,
	sessionCount: 10_000,
	cardSegmentCount: 2_000,
	segmentBreakCount: 10_000
} as const;

export const CADENCE_ZIP_EPOCH = new Date('1980-01-01T00:00:00.000Z');
