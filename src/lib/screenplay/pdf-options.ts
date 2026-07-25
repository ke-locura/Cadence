import type { ScriptDocument } from './types';

export interface PdfExportOptions {
	fileName: string;
	includeTitlePage: boolean;
	includeSceneNumbers: boolean;
	includePageNumbers: boolean;
	includeRevisionMarks: boolean;
	includeProductionNotes: boolean;
}

export const DEFAULT_PDF_OPTIONS: PdfExportOptions = {
	fileName: 'Screenplay.pdf',
	includeTitlePage: true,
	includeSceneNumbers: true,
	includePageNumbers: true,
	includeRevisionMarks: false,
	includeProductionNotes: false
};

export function sanitizePdfFileName(title: string): string {
	const withoutUnsafeCharacters = [...title]
		.filter((character) => character.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(character))
		.join('');
	const safe = withoutUnsafeCharacters
		.trim()
		.replace(/\.pdf$/iu, '')
		.replace(/\s+/gu, '-')
		.replace(/-+/gu, '-')
		.replace(/^[-.]+|[-.]+$/gu, '');
	return `${safe || 'Screenplay'}.pdf`;
}

export function hasExportableScreenplayContent(document: ScriptDocument): boolean {
	return document.elements.some(
		(element) =>
			!element.archived &&
			!element.hidden &&
			!['note', 'title_page_field', 'page_break'].includes(element.type) &&
			element.text.trim().length > 0
	);
}

/** Use the OFL-licensed GNU Unifont fallback for any non-ASCII screenplay text. */
export function screenplayRequiresUnicodeFont(document: ScriptDocument): boolean {
	const text = [
		document.title,
		document.metadata.author ?? '',
		...document.elements.map((element) => element.text)
	].join('\n');
	return [...text].some((character) => (character.codePointAt(0) ?? 0) > 0x7f);
}
