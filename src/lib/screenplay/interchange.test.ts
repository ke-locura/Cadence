import { describe, expect, it } from 'vitest';
import {
	INTERCHANGE_FORMAT_LABEL,
	parseInterchange,
	serializeInterchange,
	type InterchangeExportFormat
} from './interchange';
import { shortScreenplay } from './fixtures';
import { scriptDocumentSchema } from './schemas';

const TARGET = { projectId: 'project-1', id: 'doc-1', title: 'Round Trip' };

describe('interchange format dispatch', () => {
	it('serializes every export format to non-empty output', async () => {
		const formats: InterchangeExportFormat[] = ['fountain', 'fdx', 'plain-text', 'json'];

		for (const format of formats) {
			const output = await serializeInterchange(format, shortScreenplay);
			expect(output.length, `${format} produced empty output`).toBeGreaterThan(0);
		}
	});

	it('produces a parseable document for each importable format', async () => {
		for (const format of ['fountain', 'fdx'] as const) {
			const raw = await serializeInterchange(format, shortScreenplay);
			const result = await parseInterchange(format, raw, TARGET);

			expect(result.ok, `${format} failed to round-trip`).toBe(true);
			if (!result.ok) continue;
			expect(() => scriptDocumentSchema.parse(result.document)).not.toThrow();
			expect(result.document.elements.length).toBeGreaterThan(0);
		}
	});

	it('reports a readable error instead of throwing on unusable input', async () => {
		for (const format of ['fountain', 'fdx'] as const) {
			const result = await parseInterchange(format, '   ', TARGET);

			expect(result.ok, `${format} accepted blank input`).toBe(false);
			if (result.ok) continue;
			expect(result.error.length).toBeGreaterThan(0);
		}
	});

	it('exports Cadence JSON that parses back as a valid document', async () => {
		const json = await serializeInterchange('json', shortScreenplay);

		expect(() => scriptDocumentSchema.parse(JSON.parse(json))).not.toThrow();
	});

	it('labels every export format for user-facing messages', () => {
		const formats: InterchangeExportFormat[] = ['fountain', 'fdx', 'plain-text', 'json'];

		for (const format of formats) {
			expect(INTERCHANGE_FORMAT_LABEL[format]).toBeTruthy();
		}
	});
});
