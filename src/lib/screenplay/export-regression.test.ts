import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, type PDFPage } from 'pdf-lib';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPagedExportScreenplay, longExportScreenplay, rtlDocument } from './fixtures';
import { measureElementLines, paginateDocument, US_LETTER_LAYOUT } from './pagination';
import {
	createPdfForDocument,
	DEFAULT_PDF_OPTIONS,
	generateScreenplayPdf,
	screenplayRequiresUnicodeFont
} from './pdf';

let courierPrimeBytes: ArrayBuffer;
let unifontBytes: ArrayBuffer;

beforeAll(async () => {
	const bytes = await readFile(
		resolve('node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff')
	);
	courierPrimeBytes = Uint8Array.from(bytes).buffer;
	const unicodeBytes = await readFile(
		resolve('node_modules/@fontsource/unifont/files/unifont-latin-400-normal.woff')
	);
	unifontBytes = Uint8Array.from(unicodeBytes).buffer;
});

afterEach(() => {
	vi.unstubAllGlobals();
});

function stubFontFetch(bytes: ArrayBuffer = courierPrimeBytes): void {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(bytes, { status: 200 }))
	);
}

function decodedPageContents(page: PDFPage): string {
	const contents = page.node.Contents();
	if (!contents) return '';
	const streams =
		contents instanceof PDFArray
			? Array.from({ length: contents.size() }, (_, index) => contents.lookup(index, PDFRawStream))
			: contents instanceof PDFRawStream
				? [contents]
				: [];
	return streams
		.map((stream) => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
		.join('\n');
}

function textDrawCount(page: PDFPage): number {
	return decodedPageContents(page).match(/\sTj\b/gu)?.length ?? 0;
}

describe('long screenplay export regression', () => {
	/**
	 * Embedding Unifont means pdf-lib subsets a very large font, which takes
	 * around 14 seconds of genuine work on its own. Under full-suite
	 * parallelism that same work contends for cores and can cross 30 seconds,
	 * so the deadline is set well clear of the load case. It is a ceiling
	 * against a hang, not a performance assertion; the performance suite owns
	 * those.
	 */
	it('embeds the licensed Unicode fallback for non-Latin screenplay text', async () => {
		stubFontFetch(unifontBytes);
		expect(screenplayRequiresUnicodeFont(rtlDocument)).toBe(true);
		const { blob, pagination } = await createPdfForDocument(rtlDocument, {
			...DEFAULT_PDF_OPTIONS,
			fileName: 'unicode-screenplay.pdf',
			includeTitlePage: true
		});
		const pdf = await PDFDocument.load(await blob.arrayBuffer());

		expect(blob.type).toBe('application/pdf');
		expect(blob.size).toBeGreaterThan(1_000);
		expect(pdf.getPageCount()).toBe(pagination.pageCount);
		expect(pdf.getPageCount()).toBeGreaterThan(0);
	}, 120_000);

	it('paginates every source line in deterministic order without clipping', () => {
		const pagination = paginateDocument(longExportScreenplay);
		const repeated = paginateDocument(longExportScreenplay);
		const sourceElements = [...longExportScreenplay.elements]
			.filter((element) => !element.archived && !element.hidden && element.type !== 'page_break')
			.sort((left, right) => left.position - right.position);

		expect(
			longExportScreenplay.elements.filter((element) => element.type === 'scene_heading')
		).toHaveLength(36);
		expect(
			new Set(
				longExportScreenplay.elements
					.filter((element) => element.type === 'character')
					.map((element) => element.characterId)
			).size
		).toBe(12);
		expect(longExportScreenplay.elements.some((element) => element.type === 'parenthetical')).toBe(
			true
		);
		expect(longExportScreenplay.elements.some((element) => element.type === 'transition')).toBe(
			true
		);
		expect(
			longExportScreenplay.elements.some(
				(element) => element.type === 'action' && element.text.split('\n').length >= 100
			)
		).toBe(true);
		expect(
			longExportScreenplay.elements.some(
				(element) => element.type === 'dialogue' && element.text.split('\n').length >= 80
			)
		).toBe(true);

		expect(pagination).toEqual(repeated);
		expect(pagination.pageCount).toBe(24);
		expect(pagination.warnings).toEqual([]);
		expect(pagination.continuationFragments.some((fragment) => fragment.generated === 'more')).toBe(
			true
		);
		expect(
			pagination.continuationFragments.some(
				(fragment) => fragment.generated === 'continued_character'
			)
		).toBe(true);

		const renderedLines = new Map<string, string[]>();
		const renderedOrder: string[] = [];
		for (const page of pagination.pages) {
			for (const fragment of page.fragments) {
				expect(fragment.startLine).toBeGreaterThanOrEqual(0);
				expect(fragment.lineCount).toBe(fragment.lines.length);
				expect(
					fragment.startLine + fragment.lineCount,
					`${fragment.id} must fit on page ${page.number}`
				).toBeLessThanOrEqual(US_LETTER_LAYOUT.linesPerPage);
				expect(
					US_LETTER_LAYOUT.page.marginLeftPt + fragment.indentPt + fragment.widthPt
				).toBeLessThanOrEqual(US_LETTER_LAYOUT.page.widthPt - US_LETTER_LAYOUT.page.marginRightPt);
				if (fragment.generated !== 'none') continue;
				if (!renderedLines.has(fragment.sourceElementId)) {
					renderedLines.set(fragment.sourceElementId, []);
					renderedOrder.push(fragment.sourceElementId);
				}
				renderedLines.get(fragment.sourceElementId)?.push(...fragment.lines);
			}
		}

		expect(renderedOrder).toEqual(sourceElements.map((element) => element.id));
		expect(Object.keys(pagination.elementPlacements).sort()).toEqual(
			sourceElements.map((element) => element.id).sort()
		);
		for (const element of sourceElements) {
			expect(renderedLines.get(element.id), `complete output for ${element.id}`).toEqual(
				measureElementLines(element)
			);
		}
	});

	it('writes every paginated line to a valid Letter-sized PDF', async () => {
		stubFontFetch();
		const pagination = paginateDocument(longExportScreenplay);
		const options = {
			...DEFAULT_PDF_OPTIONS,
			fileName: 'The-Violet-Signal.pdf',
			includeTitlePage: true,
			includeSceneNumbers: true,
			includePageNumbers: true
		};
		const blob = await generateScreenplayPdf(longExportScreenplay, pagination, options);
		const pdf = await PDFDocument.load(await blob.arrayBuffer());

		expect(blob.type).toBe('application/pdf');
		expect(blob.size).toBeGreaterThan(10_000);
		expect(pdf.getPageCount()).toBe(pagination.pageCount);
		let scriptPageNumber = 0;
		for (let pageIndex = 0; pageIndex < pagination.pages.length; pageIndex += 1) {
			const paginatedPage = pagination.pages[pageIndex];
			const pdfPage = pdf.getPage(pageIndex);
			if (paginatedPage.kind === 'script') scriptPageNumber += 1;
			const sourceLineDraws = paginatedPage.fragments.reduce(
				(total, fragment) => total + fragment.lines.length,
				0
			);
			const sceneNumberDraws =
				paginatedPage.fragments.filter((fragment) => fragment.sceneNumber).length * 2;
			const pageNumberDraws = paginatedPage.kind === 'script' && scriptPageNumber > 1 ? 1 : 0;

			expect(textDrawCount(pdfPage), `draw operations on PDF page ${pageIndex + 1}`).toBe(
				sourceLineDraws + sceneNumberDraws + pageNumberDraws
			);
			expect(pdfPage.getWidth()).toBe(US_LETTER_LAYOUT.page.widthPt);
			expect(pdfPage.getHeight()).toBe(US_LETTER_LAYOUT.page.heightPt);
		}
	}, 30_000);

	it('exports more than one hundred pages in exact order', async () => {
		stubFontFetch();
		const document = createPagedExportScreenplay(101);
		const expected = paginateDocument(document);
		expect(expected.pageCount).toBe(101);
		for (let index = 0; index < expected.pages.length; index += 1) {
			expect(expected.pages[index].fragments.map((fragment) => fragment.text)).toEqual([
				`PAGE ${String(index + 1).padStart(3, '0')} EXPORT SENTINEL.`
			]);
		}

		const { blob, pagination } = await createPdfForDocument(document, {
			...DEFAULT_PDF_OPTIONS,
			fileName: '101-page-export.pdf',
			includeTitlePage: false,
			includeSceneNumbers: false,
			includePageNumbers: false
		});
		const pdf = await PDFDocument.load(await blob.arrayBuffer());

		expect(pagination).toEqual(expected);
		expect(pdf.getPageCount()).toBe(101);
		expect(pdf.getPages().map(textDrawCount)).toEqual(Array.from({ length: 101 }, () => 1));
	}, 30_000);
});
