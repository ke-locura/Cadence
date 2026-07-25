import { unzipSync, zipSync, type Zippable } from 'fflate';
import {
	CADENCE_ARCHIVE_ENTRIES,
	CADENCE_ARCHIVE_LIMITS,
	CADENCE_PROJECT_FORMAT,
	CADENCE_PROJECT_MIME,
	CADENCE_PROJECT_TYPE,
	CADENCE_ZIP_EPOCH,
	type CadenceArchiveEntryName
} from './constants';
import { CadenceFileError, asCadenceFileError } from './errors';
import { migrateCadenceBundle, type RawCadenceArchiveBundle } from './migrations';
import {
	cadenceManifestHeaderSchema,
	type CadenceArchiveBundle,
	type CadenceArchiveBundleInput
} from './schemas';
import { validateCadenceBundle } from './validate';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const MIN_EOCD_SIZE = 22;
const MAX_ZIP_COMMENT_SIZE = 65_535;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const UTF8_ENCODER = new TextEncoder();
const ENTRY_SET = new Set<string>(CADENCE_ARCHIVE_ENTRIES);

export interface CadenceZipEntryInfo {
	name: CadenceArchiveEntryName;
	compressedSize: number;
	uncompressedSize: number;
	compression: 0 | 8;
}

export interface CadenceProjectPreview {
	title: string;
	author: string | null;
	projectType: 'screenplay';
	lastModifiedAt: string;
	formatVersion: number;
	sceneCount: number;
	assetCount: number;
}

export interface ReadCadenceArchiveResult {
	bundle: CadenceArchiveBundle;
	preview: CadenceProjectPreview;
	warnings: string[];
	entries: CadenceZipEntryInfo[];
}

function uint8(input: Uint8Array | ArrayBuffer): Uint8Array {
	return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function viewOf(bytes: Uint8Array): DataView {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function findEndOfCentralDirectory(bytes: Uint8Array, view: DataView): number {
	const minimum = Math.max(0, bytes.length - MIN_EOCD_SIZE - MAX_ZIP_COMMENT_SIZE);
	for (let offset = bytes.length - MIN_EOCD_SIZE; offset >= minimum; offset -= 1) {
		if (view.getUint32(offset, true) === EOCD_SIGNATURE) return offset;
	}
	throw new CadenceFileError('invalid_archive', 'The file is not a valid ZIP archive.');
}

function decodeEntryName(bytes: Uint8Array): string {
	try {
		return UTF8_DECODER.decode(bytes);
	} catch {
		throw new CadenceFileError('malformed_utf8', 'A ZIP entry name is not valid UTF-8.');
	}
}

function validateEntryPath(name: string): asserts name is CadenceArchiveEntryName {
	const hasControlCharacter = [...name].some((character) => {
		const codePoint = character.codePointAt(0) ?? 0;
		return codePoint <= 0x1f || codePoint === 0x7f;
	});
	if (
		name.length === 0 ||
		name.includes('\0') ||
		hasControlCharacter ||
		name.includes('\\') ||
		name.startsWith('/') ||
		/^[a-z]:/iu.test(name)
	) {
		throw new CadenceFileError('unsafe_path', 'The project archive contains an unsafe path.');
	}
	const segments = name.split('/');
	if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
		throw new CadenceFileError('unsafe_path', 'The project archive contains an unsafe path.');
	}
	if (!ENTRY_SET.has(name)) {
		throw new CadenceFileError(
			'unexpected_entry',
			`The project archive contains an unsupported entry: ${name}.`
		);
	}
}

/**
 * Inspect the central directory before any data is inflated. ZIP64, encrypted,
 * multi-disk, symlink and non-v1 entries are deliberately unsupported.
 */
export function inspectCadenceZip(input: Uint8Array | ArrayBuffer): CadenceZipEntryInfo[] {
	const bytes = uint8(input);
	if (bytes.byteLength > CADENCE_ARCHIVE_LIMITS.compressedBytes) {
		throw new CadenceFileError('archive_too_large', 'The Cadence project file is too large.');
	}
	if (bytes.byteLength < MIN_EOCD_SIZE) {
		throw new CadenceFileError('invalid_archive', 'The file is not a valid ZIP archive.');
	}
	const view = viewOf(bytes);
	const eocd = findEndOfCentralDirectory(bytes, view);
	const diskNumber = view.getUint16(eocd + 4, true);
	const centralDisk = view.getUint16(eocd + 6, true);
	const entriesOnDisk = view.getUint16(eocd + 8, true);
	const totalEntries = view.getUint16(eocd + 10, true);
	const centralSize = view.getUint32(eocd + 12, true);
	const centralOffset = view.getUint32(eocd + 16, true);
	const commentLength = view.getUint16(eocd + 20, true);
	if (eocd + MIN_EOCD_SIZE + commentLength !== bytes.length) {
		throw new CadenceFileError('invalid_archive', 'The ZIP directory is malformed.');
	}
	if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== totalEntries) {
		throw new CadenceFileError('invalid_archive', 'Multi-disk ZIP archives are not supported.');
	}
	if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
		throw new CadenceFileError('invalid_archive', 'ZIP64 project archives are not supported.');
	}
	if (totalEntries > CADENCE_ARCHIVE_LIMITS.entryCount) {
		throw new CadenceFileError('archive_too_large', 'The project archive contains too many files.');
	}
	const centralEnd = centralOffset + centralSize;
	if (centralOffset > eocd || centralEnd > eocd || !Number.isSafeInteger(centralEnd)) {
		throw new CadenceFileError('invalid_archive', 'The ZIP directory points outside the archive.');
	}

	const entries: CadenceZipEntryInfo[] = [];
	const seen = new Set<string>();
	let totalUncompressed = 0;
	let cursor = centralOffset;
	for (let index = 0; index < totalEntries; index += 1) {
		if (cursor + 46 > centralEnd || view.getUint32(cursor, true) !== CENTRAL_SIGNATURE) {
			throw new CadenceFileError('invalid_archive', 'The ZIP central directory is malformed.');
		}
		const flags = view.getUint16(cursor + 8, true);
		const compression = view.getUint16(cursor + 10, true);
		const compressedSize = view.getUint32(cursor + 20, true);
		const uncompressedSize = view.getUint32(cursor + 24, true);
		const nameLength = view.getUint16(cursor + 28, true);
		const extraLength = view.getUint16(cursor + 30, true);
		const entryCommentLength = view.getUint16(cursor + 32, true);
		const entryDisk = view.getUint16(cursor + 34, true);
		const externalAttributes = view.getUint32(cursor + 38, true);
		const localHeaderOffset = view.getUint32(cursor + 42, true);
		const next = cursor + 46 + nameLength + extraLength + entryCommentLength;
		if (next > centralEnd || localHeaderOffset >= centralOffset) {
			throw new CadenceFileError('invalid_archive', 'A ZIP entry is malformed.');
		}
		if ((flags & 0x1) !== 0) {
			throw new CadenceFileError('invalid_archive', 'Encrypted ZIP entries are not supported.');
		}
		if (compression !== 0 && compression !== 8) {
			throw new CadenceFileError('invalid_archive', 'The ZIP compression method is unsupported.');
		}
		if (entryDisk !== 0 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
			throw new CadenceFileError('invalid_archive', 'The ZIP entry uses an unsupported layout.');
		}
		const unixFileType = (externalAttributes >>> 16) & 0xf000;
		if (unixFileType === 0xa000) {
			throw new CadenceFileError('unsafe_path', 'Symbolic links are not allowed in project files.');
		}
		const name = decodeEntryName(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
		validateEntryPath(name);
		const collisionKey = name.toLocaleLowerCase('en-US');
		if (seen.has(collisionKey)) {
			throw new CadenceFileError(
				'duplicate_entry',
				`The project archive contains a duplicate entry: ${name}.`
			);
		}
		seen.add(collisionKey);
		const limit = CADENCE_ARCHIVE_LIMITS.entryBytes[name];
		if (uncompressedSize > limit || compressedSize > CADENCE_ARCHIVE_LIMITS.compressedBytes) {
			throw new CadenceFileError(
				'archive_too_large',
				`The ${name} entry exceeds the supported size.`
			);
		}
		totalUncompressed += uncompressedSize;
		if (totalUncompressed > CADENCE_ARCHIVE_LIMITS.totalUncompressedBytes) {
			throw new CadenceFileError('archive_too_large', 'The expanded project is too large.');
		}
		entries.push({
			name,
			compressedSize,
			uncompressedSize,
			compression: compression as 0 | 8
		});
		cursor = next;
	}
	if (cursor !== centralEnd) {
		throw new CadenceFileError('invalid_archive', 'The ZIP central directory has trailing data.');
	}
	for (const required of CADENCE_ARCHIVE_ENTRIES) {
		if (!seen.has(required)) {
			throw new CadenceFileError('missing_entry', `The project archive is missing ${required}.`);
		}
	}
	if (entries.length !== CADENCE_ARCHIVE_ENTRIES.length) {
		throw new CadenceFileError('unexpected_entry', 'The project archive has unsupported entries.');
	}
	return entries;
}

function stableJson(value: unknown): string {
	if (value === null || typeof value !== 'object') return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
	const object = value as Record<string, unknown>;
	const properties = Object.keys(object)
		.filter((key) => object[key] !== undefined)
		.sort()
		.map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`);
	return `{${properties.join(',')}}`;
}

function encodeJson(name: CadenceArchiveEntryName, value: unknown): Uint8Array {
	const bytes = UTF8_ENCODER.encode(`${stableJson(value)}\n`);
	if (bytes.byteLength > CADENCE_ARCHIVE_LIMITS.entryBytes[name]) {
		throw new CadenceFileError('archive_too_large', `The ${name} entry is too large to export.`);
	}
	return bytes;
}

export function buildCadenceArchive(
	input: CadenceArchiveBundleInput | CadenceArchiveBundle
): Uint8Array {
	const { bundle } = validateCadenceBundle(input);
	const files: Zippable = {
		'manifest.json': encodeJson('manifest.json', bundle.manifest),
		'screenplay.json': encodeJson('screenplay.json', bundle.screenplay),
		'entities.json': encodeJson('entities.json', bundle.entities),
		'workspace.json': encodeJson('workspace.json', bundle.workspace),
		'history.json': encodeJson('history.json', bundle.history)
	};
	const archive = zipSync(files, { level: 6, mtime: CADENCE_ZIP_EPOCH });
	inspectCadenceZip(archive);
	return archive;
}

export function buildCadenceProjectBlob(
	input: CadenceArchiveBundleInput | CadenceArchiveBundle
): Blob {
	const archive = buildCadenceArchive(input);
	return new Blob([archive as BlobPart], { type: CADENCE_PROJECT_MIME });
}

function decodeJson(name: CadenceArchiveEntryName, bytes: Uint8Array): unknown {
	let source: string;
	try {
		source = UTF8_DECODER.decode(bytes);
	} catch {
		throw new CadenceFileError('malformed_utf8', `${name} is not valid UTF-8.`);
	}
	try {
		return JSON.parse(source) as unknown;
	} catch {
		throw new CadenceFileError('malformed_json', `${name} is not valid JSON.`);
	}
}

export function createCadenceProjectPreview(bundle: CadenceArchiveBundle): CadenceProjectPreview {
	return {
		title: bundle.manifest.title,
		author: bundle.manifest.author,
		projectType: bundle.manifest.projectType,
		lastModifiedAt: bundle.manifest.updatedAt,
		formatVersion: bundle.manifest.formatVersion,
		sceneCount: bundle.screenplay.elements.filter((element) => element.type === 'scene_heading')
			.length,
		assetCount: bundle.manifest.assets.length
	};
}

export function readCadenceArchive(input: Uint8Array | ArrayBuffer): ReadCadenceArchiveResult {
	try {
		const bytes = uint8(input);
		const entries = inspectCadenceZip(bytes);
		let expanded: Record<string, Uint8Array>;
		try {
			expanded = unzipSync(bytes, {
				filter: (file) => {
					validateEntryPath(file.name);
					return file.originalSize <= CADENCE_ARCHIVE_LIMITS.entryBytes[file.name];
				}
			});
		} catch (error) {
			if (error instanceof CadenceFileError) throw error;
			throw new CadenceFileError(
				'invalid_archive',
				'The ZIP data could not be expanded.',
				error instanceof Error ? error.message : undefined
			);
		}
		let actualTotal = 0;
		const raw = {} as Record<CadenceArchiveEntryName, unknown>;
		for (const entry of entries) {
			const content = expanded[entry.name];
			if (!content) {
				throw new CadenceFileError('missing_entry', `The project is missing ${entry.name}.`);
			}
			if (content.byteLength > CADENCE_ARCHIVE_LIMITS.entryBytes[entry.name]) {
				throw new CadenceFileError(
					'archive_too_large',
					`The expanded ${entry.name} entry is too large.`
				);
			}
			actualTotal += content.byteLength;
			if (actualTotal > CADENCE_ARCHIVE_LIMITS.totalUncompressedBytes) {
				throw new CadenceFileError('archive_too_large', 'The expanded project is too large.');
			}
			raw[entry.name] = decodeJson(entry.name, content);
		}

		const headerResult = cadenceManifestHeaderSchema.safeParse(raw['manifest.json']);
		if (!headerResult.success || headerResult.data.format !== CADENCE_PROJECT_FORMAT) {
			throw new CadenceFileError('invalid_manifest', 'The project manifest is invalid.');
		}
		if (headerResult.data.projectType !== CADENCE_PROJECT_TYPE) {
			throw new CadenceFileError(
				'wrong_project_type',
				'Only screenplay projects can be opened in Cadence.'
			);
		}
		const migrated = migrateCadenceBundle(
			{
				manifest: raw['manifest.json'],
				screenplay: raw['screenplay.json'],
				entities: raw['entities.json'],
				workspace: raw['workspace.json'],
				history: raw['history.json']
			} satisfies RawCadenceArchiveBundle,
			headerResult.data.formatVersion
		);
		return {
			bundle: migrated.bundle,
			preview: createCadenceProjectPreview(migrated.bundle),
			warnings: migrated.warnings,
			entries
		};
	} catch (error) {
		throw asCadenceFileError(error);
	}
}
