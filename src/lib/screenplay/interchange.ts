/**
 * The one place that maps an interchange format to its parser and serializer.
 *
 * Format dispatch used to be spread across the editor store and the toolbar,
 * which let the two disagree about which formats existed and how failures were
 * reported. Callers now name a format and get a uniform result.
 */
import { importFountainDocument } from './parser';
import { serializeToPlainText } from './plain-text';
import { serializeToFountain, serializeToJson } from './serializer';
import type { ScriptDocument } from './types';

/** Formats a writer can import over a whole screenplay. */
export type InterchangeImportFormat = 'fountain' | 'fdx';

/** Formats a writer can export. `json` is Cadence's own lossless document form. */
export type InterchangeExportFormat = 'fountain' | 'fdx' | 'plain-text' | 'json';

export const INTERCHANGE_FORMAT_LABEL: Record<InterchangeExportFormat, string> = {
	fountain: 'Fountain',
	fdx: 'Final Draft',
	'plain-text': 'Plain-text',
	json: 'Cadence document'
};

export interface InterchangeParseOptions {
	projectId: string;
	id: string;
	title: string;
}

export type InterchangeParseResult =
	| { ok: true; document: ScriptDocument }
	| { ok: false; error: string };

/** Result of a whole-document import attempt. */
export type InterchangeImportResult = { ok: true } | { ok: false; error: string };

/**
 * Parse an interchange file into a candidate document. This never touches
 * persisted state; the caller decides whether to adopt the result.
 *
 * Final Draft support is loaded on demand because its XML parser is large and
 * most sessions never import one.
 */
export async function parseInterchange(
	format: InterchangeImportFormat,
	raw: string,
	options: InterchangeParseOptions
): Promise<InterchangeParseResult> {
	if (format === 'fountain') return importFountainDocument(raw, options);
	const { importFdxDocument } = await import('./fdx');
	return importFdxDocument(raw, options);
}

/** Serialize a document to an interchange format. */
export async function serializeInterchange(
	format: InterchangeExportFormat,
	document: ScriptDocument
): Promise<string> {
	switch (format) {
		case 'fountain':
			return serializeToFountain(document);
		case 'plain-text':
			return serializeToPlainText(document);
		case 'json':
			return serializeToJson(document);
		case 'fdx': {
			const { serializeToFdx } = await import('./fdx');
			return serializeToFdx(document);
		}
	}
}
