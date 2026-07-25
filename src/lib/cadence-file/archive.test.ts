import { describe, expect, it } from 'vitest';
import { zipSync, type Zippable } from 'fflate';
import {
	CADENCE_ARCHIVE_ENTRIES,
	CADENCE_ARCHIVE_LIMITS,
	CADENCE_PROJECT_MIME,
	CADENCE_ZIP_EPOCH
} from './constants';
import { CadenceFileError, type CadenceFileErrorCode } from './errors';
import {
	buildCadenceArchive,
	buildCadenceProjectBlob,
	inspectCadenceZip,
	readCadenceArchive
} from './archive';
import { validateCadenceBundle } from './validate';
import { createCadenceTestBundle } from './test-utils';

const encoder = new TextEncoder();

function expectCadenceError(run: () => unknown, code: CadenceFileErrorCode): void {
	try {
		run();
		expect.unreachable(`Expected CadenceFileError(${code})`);
	} catch (error) {
		expect(error).toBeInstanceOf(CadenceFileError);
		expect((error as CadenceFileError).code).toBe(code);
	}
}

function filesForBundle(
	input: ReturnType<typeof createCadenceTestBundle> = createCadenceTestBundle()
): Record<string, Uint8Array> {
	const bundle = input as Record<string, unknown>;
	return {
		'manifest.json': encoder.encode(JSON.stringify(bundle.manifest)),
		'screenplay.json': encoder.encode(JSON.stringify(bundle.screenplay)),
		'entities.json': encoder.encode(JSON.stringify(bundle.entities)),
		'workspace.json': encoder.encode(JSON.stringify(bundle.workspace)),
		'history.json': encoder.encode(JSON.stringify(bundle.history))
	};
}

function zipFiles(files: Zippable): Uint8Array {
	return zipSync(files, { level: 6, mtime: CADENCE_ZIP_EPOCH });
}

function lastSequence(bytes: Uint8Array, needleText: string): number {
	const needle = encoder.encode(needleText);
	outer: for (let index = bytes.length - needle.length; index >= 0; index -= 1) {
		for (let part = 0; part < needle.length; part += 1) {
			if (bytes[index + part] !== needle[part]) continue outer;
		}
		return index;
	}
	return -1;
}

function centralHeaderFor(bytes: Uint8Array, name: string): number {
	const nameOffset = lastSequence(bytes, name);
	expect(nameOffset).toBeGreaterThanOrEqual(46);
	const header = nameOffset - 46;
	expect(
		new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(header, true)
	).toBe(0x02014b50);
	return header;
}

describe('Cadence v1 archive', () => {
	it('builds a deterministic exact-five-entry archive and round-trips every section', () => {
		const input = createCadenceTestBundle();
		const expected = validateCadenceBundle(input).bundle;
		const first = buildCadenceArchive(input);
		const second = buildCadenceArchive(input);

		expect(first).toEqual(second);
		expect(
			inspectCadenceZip(first)
				.map((entry) => entry.name)
				.sort()
		).toEqual([...CADENCE_ARCHIVE_ENTRIES].sort());
		const result = readCadenceArchive(first);
		expect(result.bundle).toEqual(expected);
		expect(result.preview).toEqual({
			title: 'Violet Night',
			author: 'ليلى أحمد',
			projectType: 'screenplay',
			lastModifiedAt: '2026-07-20T12:00:00.000Z',
			formatVersion: 1,
			sceneCount: 1,
			assetCount: 0
		});
		expect(result.warnings).toEqual([]);
	});

	it('defaults missing Scene Card comfort preferences in older v1 archives', () => {
		const input = createCadenceTestBundle();
		delete input.workspace.cardDetailsOpen;
		delete input.workspace.cardNavigatorOpen;
		delete input.workspace.boundScrollTop;
		delete input.workspace.cardScrollTop;

		const read = readCadenceArchive(zipFiles(filesForBundle(input)));

		expect(read.bundle.workspace.cardDetailsOpen).toBe(false);
		expect(read.bundle.workspace.cardNavigatorOpen).toBe(false);
		expect(read.bundle.workspace.boundScrollTop).toBe(0);
		expect(read.bundle.workspace.cardScrollTop).toBe(0);
	});

	it('preserves Unicode, RTL content, and an empty optional history/assets set', () => {
		const input = createCadenceTestBundle();
		input.history.snapshots = [];
		input.history.writingSessions = [];
		const read = readCadenceArchive(buildCadenceArchive(input));

		expect(read.bundle.manifest.assets).toEqual([]);
		expect(read.bundle.history).toEqual({
			schemaVersion: 1,
			snapshots: [],
			writingSessions: []
		});
		expect(read.bundle.screenplay.direction).toBe('rtl');
		expect(read.bundle.screenplay.metadata.author).toBe('ليلى أحمد');
		expect(read.bundle.screenplay.elements[1].text).toContain('المطر');
		expect(read.bundle.screenplay.elements[1].text).toContain('🌧️');
	});

	it('returns the native MIME type for the project blob', () => {
		const blob = buildCadenceProjectBlob(createCadenceTestBundle());
		expect(blob.type).toBe(CADENCE_PROJECT_MIME);
		expect(blob.size).toBeGreaterThan(100);
	});

	it('clamps resumable workspace positions without changing screenplay content', () => {
		const input = createCadenceTestBundle();
		input.workspace.activeSceneId = 'missing-scene';
		input.workspace.activeElementId = 'missing-element';
		input.workspace.cursor = { elementId: 'action-1', offset: 99_999 };
		input.workspace.zoom = 9;
		input.workspace.cardSegments.push({
			sceneId: 'missing-scene',
			breakBeforeElementIds: ['missing-element']
		});
		input.workspace.collapsedSceneIds.push('missing-scene');
		const result = readCadenceArchive(zipFiles(filesForBundle(input)));

		expect(result.bundle.workspace.activeSceneId).toBe('scene-1');
		expect(result.bundle.workspace.activeElementId).toBe('action-1');
		expect(result.bundle.workspace.cursor).toEqual({
			elementId: 'action-1',
			offset: result.bundle.screenplay.elements[1].text.length
		});
		expect(result.bundle.workspace.zoom).toBe(1.5);
		expect(result.bundle.workspace.cardSegments).toHaveLength(1);
		expect(result.bundle.workspace.collapsedSceneIds).toEqual(['scene-1']);
		expect(result.warnings.length).toBeGreaterThanOrEqual(5);
	});

	it('rejects corrupt ZIPs and compressed files above the hard cap', () => {
		expectCadenceError(() => readCadenceArchive(new Uint8Array([1, 2, 3, 4])), 'invalid_archive');
		expectCadenceError(
			() => inspectCadenceZip(new Uint8Array(CADENCE_ARCHIVE_LIMITS.compressedBytes + 1)),
			'archive_too_large'
		);
	});

	it('rejects missing required entries and malformed JSON/UTF-8', () => {
		const missing = filesForBundle();
		delete missing['manifest.json'];
		expectCadenceError(() => readCadenceArchive(zipFiles(missing)), 'missing_entry');

		const malformedJson = filesForBundle();
		malformedJson['screenplay.json'] = encoder.encode('{not json');
		expectCadenceError(() => readCadenceArchive(zipFiles(malformedJson)), 'malformed_json');

		const malformedUtf8 = filesForBundle();
		malformedUtf8['workspace.json'] = new Uint8Array([0xff, 0xfe]);
		expectCadenceError(() => readCadenceArchive(zipFiles(malformedUtf8)), 'malformed_utf8');
	});

	it('rejects a wrong project type, a future version, and unknown strict fields', () => {
		const wrongType = filesForBundle();
		wrongType['manifest.json'] = encoder.encode(
			JSON.stringify({
				...JSON.parse(new TextDecoder().decode(wrongType['manifest.json'])),
				projectType: 'novel'
			})
		);
		expectCadenceError(() => readCadenceArchive(zipFiles(wrongType)), 'wrong_project_type');

		const future = filesForBundle();
		future['manifest.json'] = encoder.encode(
			JSON.stringify({
				...JSON.parse(new TextDecoder().decode(future['manifest.json'])),
				formatVersion: 2
			})
		);
		expectCadenceError(() => readCadenceArchive(zipFiles(future)), 'unsupported_version');

		const unknownField = filesForBundle();
		unknownField['manifest.json'] = encoder.encode(
			JSON.stringify({
				...JSON.parse(new TextDecoder().decode(unknownField['manifest.json'])),
				executable: '<script />'
			})
		);
		expectCadenceError(() => readCadenceArchive(zipFiles(unknownField)), 'invalid_data');
	});

	it('rejects a current screenplay block whose explicit character link is missing', () => {
		const input = createCadenceTestBundle();
		input.entities.characters = [];

		expectCadenceError(
			() => readCadenceArchive(zipFiles(filesForBundle(input))),
			'broken_reference'
		);
	});

	it('rejects traversal, unexpected asset/script entries, and case-insensitive duplicates', () => {
		const traversal = filesForBundle();
		delete traversal['manifest.json'];
		traversal['../evil.jsonx'] = encoder.encode('{}');
		expectCadenceError(() => readCadenceArchive(zipFiles(traversal)), 'unsafe_path');

		const script = filesForBundle();
		script['assets/payload.html'] = encoder.encode('<script>alert(1)</script>');
		expectCadenceError(() => readCadenceArchive(zipFiles(script)), 'unexpected_entry');

		const duplicate = zipFiles(filesForBundle());
		const entityNameOffset = lastSequence(duplicate, 'entities.json');
		expect(entityNameOffset).toBeGreaterThanOrEqual(0);
		duplicate.set(encoder.encode('manifest.json'), entityNameOffset);
		expectCadenceError(() => readCadenceArchive(duplicate), 'duplicate_entry');
	});

	it('rejects an entry whose declared expanded size exceeds its quota before inflation', () => {
		const archive = zipFiles(filesForBundle());
		const header = centralHeaderFor(archive, 'manifest.json');
		new DataView(archive.buffer, archive.byteOffset, archive.byteLength).setUint32(
			header + 24,
			CADENCE_ARCHIVE_LIMITS.entryBytes['manifest.json'] + 1,
			true
		);
		expectCadenceError(() => readCadenceArchive(archive), 'archive_too_large');
	});
});
