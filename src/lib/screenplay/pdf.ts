import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import courierPrimeUrl from '@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff?url';
import unifontUrl from '@fontsource/unifont/files/unifont-latin-400-normal.woff?url';
import {
	paginateDocument,
	US_LETTER_LAYOUT,
	type PaginationResult,
	type PageFragment
} from './pagination';
import type { ScriptDocument } from './types';
import {
	hasExportableScreenplayContent,
	screenplayRequiresUnicodeFont,
	type PdfExportOptions
} from './pdf-options';

export {
	DEFAULT_PDF_OPTIONS,
	hasExportableScreenplayContent,
	sanitizePdfFileName,
	screenplayRequiresUnicodeFont,
	type PdfExportOptions
} from './pdf-options';

function shouldDraw(
	fragment: PageFragment,
	document: ScriptDocument,
	options: PdfExportOptions
): boolean {
	if (fragment.type !== 'note') return true;
	if (!options.includeProductionNotes) return false;
	const source = document.elements.find((element) => element.id === fragment.sourceElementId);
	return source?.type === 'note' && source.metadata.noteKind === 'production';
}

function alignedTextX(fragment: PageFragment, lineWidthPt: number, marginLeftPt: number): number {
	const columnLeft = marginLeftPt + fragment.indentPt;
	if (fragment.alignment === 'center') {
		return columnLeft + Math.max(0, (fragment.widthPt - lineWidthPt) / 2);
	}
	if (fragment.alignment === 'right') {
		return columnLeft + Math.max(0, fragment.widthPt - lineWidthPt);
	}
	return columnLeft;
}

/** Render the exact supplied pagination result; this function never repaginates. */
export async function generateScreenplayPdf(
	document: ScriptDocument,
	pagination: PaginationResult,
	options: PdfExportOptions
): Promise<Blob> {
	if (!hasExportableScreenplayContent(document)) {
		throw new Error('Write screenplay content before exporting a PDF.');
	}
	const pdf = await PDFDocument.create();
	pdf.registerFontkit(fontkit);
	const fontResponse = await fetch(
		screenplayRequiresUnicodeFont(document) ? unifontUrl : courierPrimeUrl
	);
	if (!fontResponse.ok) throw new Error('The screenplay font could not be loaded.');
	const font = await pdf.embedFont(await fontResponse.arrayBuffer(), { subset: true });
	const pages = options.includeTitlePage
		? pagination.pages
		: pagination.pages.filter((page) => page.kind !== 'title');

	let scriptPageNumber = 0;
	for (const sourcePage of pages) {
		if (sourcePage.kind === 'script') scriptPageNumber += 1;
		const page = pdf.addPage([US_LETTER_LAYOUT.page.widthPt, US_LETTER_LAYOUT.page.heightPt]);
		for (const fragment of sourcePage.fragments) {
			if (!shouldDraw(fragment, document, options)) continue;
			for (let lineIndex = 0; lineIndex < fragment.lines.length; lineIndex += 1) {
				const line = fragment.lines[lineIndex];
				const x = alignedTextX(
					fragment,
					font.widthOfTextAtSize(line, 12),
					US_LETTER_LAYOUT.page.marginLeftPt
				);
				const y =
					US_LETTER_LAYOUT.page.heightPt -
					US_LETTER_LAYOUT.page.marginTopPt -
					(fragment.startLine + lineIndex) * US_LETTER_LAYOUT.lineHeightPt;
				page.drawText(line, {
					x,
					y,
					size: 12,
					font,
					color: rgb(0, 0, 0)
				});
			}
			if (options.includeSceneNumbers && fragment.sceneNumber) {
				const y =
					US_LETTER_LAYOUT.page.heightPt -
					US_LETTER_LAYOUT.page.marginTopPt -
					fragment.startLine * US_LETTER_LAYOUT.lineHeightPt;
				page.drawText(fragment.sceneNumber, { x: 40, y, size: 10, font });
				page.drawText(fragment.sceneNumber, { x: 560, y, size: 10, font });
			}
			if (options.includeRevisionMarks) {
				const source = document.elements.find((element) => element.id === fragment.sourceElementId);
				if (source?.formatting.revisionColor) {
					const y =
						US_LETTER_LAYOUT.page.heightPt -
						US_LETTER_LAYOUT.page.marginTopPt -
						fragment.startLine * US_LETTER_LAYOUT.lineHeightPt;
					page.drawText('*', {
						x: US_LETTER_LAYOUT.page.widthPt - US_LETTER_LAYOUT.page.marginRightPt + 10,
						y,
						size: 10,
						font
					});
				}
			}
		}
		if (options.includePageNumbers && sourcePage.kind === 'script' && scriptPageNumber > 1) {
			page.drawText(String(scriptPageNumber), {
				x: US_LETTER_LAYOUT.page.widthPt - 82,
				y: US_LETTER_LAYOUT.page.heightPt - 42,
				size: 10,
				font
			});
		}
	}

	const bytes = await pdf.save();
	if (bytes.length === 0) throw new Error('The generated PDF was empty.');
	return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

export async function createPdfForDocument(
	document: ScriptDocument,
	options: PdfExportOptions
): Promise<{ blob: Blob; pagination: PaginationResult }> {
	if (!hasExportableScreenplayContent(document)) {
		throw new Error('Write screenplay content before exporting a PDF.');
	}
	const pagination = paginateDocument(document, US_LETTER_LAYOUT, {
		includeProductionNotes: options.includeProductionNotes,
		includeGeneratedTitlePage: options.includeTitlePage
	});
	return { blob: await generateScreenplayPdf(document, pagination, options), pagination };
}
