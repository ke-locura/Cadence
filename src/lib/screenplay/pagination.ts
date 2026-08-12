import type { ElementType } from './constants';
import { createTitlePageField } from './factories';
import type { ScreenplayElement, ScriptDocument } from './types';

export interface ScreenplayLayoutConfig {
	layoutVersion: string;
	page: {
		widthPt: number;
		heightPt: number;
		marginTopPt: number;
		marginRightPt: number;
		marginBottomPt: number;
		marginLeftPt: number;
	};
	lineHeightPt: number;
	linesPerPage: number;
	elements: Record<
		ElementType,
		{
			widthChars: number;
			widthPt: number;
			indentPt: number;
			leadingLines: number;
			alignment: 'left' | 'center' | 'right';
		}
	>;
}

export const US_LETTER_LAYOUT: ScreenplayLayoutConfig = {
	layoutVersion: 'cadence-letter-v1',
	page: {
		widthPt: 612,
		heightPt: 792,
		marginTopPt: 72,
		marginRightPt: 72,
		marginBottomPt: 72,
		marginLeftPt: 108
	},
	lineHeightPt: 12,
	linesPerPage: 54,
	elements: {
		scene_heading: {
			widthChars: 60,
			widthPt: 432,
			indentPt: 0,
			leadingLines: 2,
			alignment: 'left'
		},
		action: { widthChars: 60, widthPt: 432, indentPt: 0, leadingLines: 1, alignment: 'left' },
		character: {
			widthChars: 30,
			widthPt: 216,
			indentPt: 144,
			leadingLines: 1,
			alignment: 'left'
		},
		dialogue: {
			widthChars: 35,
			widthPt: 252,
			indentPt: 72,
			leadingLines: 0,
			alignment: 'left'
		},
		parenthetical: {
			widthChars: 25,
			widthPt: 180,
			indentPt: 108,
			leadingLines: 0,
			alignment: 'left'
		},
		transition: {
			widthChars: 20,
			widthPt: 144,
			indentPt: 288,
			leadingLines: 1,
			alignment: 'right'
		},
		shot: { widthChars: 60, widthPt: 432, indentPt: 0, leadingLines: 1, alignment: 'left' },
		/* Centred text spans the action measure and is centred within it. */
		centered: {
			widthChars: 60,
			widthPt: 432,
			indentPt: 0,
			leadingLines: 1,
			alignment: 'center'
		},
		/* Lyrics sit on the dialogue measure, which is where a song belongs on the
		   page, but keep a leading line so a verse is not glued to what precedes it. */
		lyrics: {
			widthChars: 35,
			widthPt: 252,
			indentPt: 72,
			leadingLines: 1,
			alignment: 'left'
		},
		/* Writer-only, and therefore never measured into a production page. The
		   metrics exist so the on-screen editor can lay it out. */
		section: {
			widthChars: 60,
			widthPt: 432,
			indentPt: 0,
			leadingLines: 2,
			alignment: 'left'
		},
		note: { widthChars: 60, widthPt: 432, indentPt: 0, leadingLines: 1, alignment: 'left' },
		act_break: {
			widthChars: 60,
			widthPt: 432,
			indentPt: 0,
			leadingLines: 2,
			alignment: 'center'
		},
		page_break: {
			widthChars: 60,
			widthPt: 432,
			indentPt: 0,
			leadingLines: 0,
			alignment: 'center'
		},
		title_page_field: {
			widthChars: 45,
			widthPt: 324,
			indentPt: 54,
			leadingLines: 1,
			alignment: 'center'
		}
	}
};

export type GeneratedFragmentKind = 'none' | 'more' | 'continued_character';

export interface PageFragment {
	id: string;
	sourceElementId: string;
	type: ElementType;
	text: string;
	lines: readonly string[];
	startLine: number;
	lineCount: number;
	indentPt: number;
	widthPt: number;
	alignment: 'left' | 'center' | 'right';
	generated: GeneratedFragmentKind;
	continuation: boolean;
	sceneNumber: string | null;
}

export interface PaginatedPage {
	number: number;
	kind: 'title' | 'script';
	fragments: readonly PageFragment[];
}

export interface ElementPlacement {
	elementId: string;
	pageNumbers: readonly number[];
}

export interface PaginationResult {
	pages: readonly PaginatedPage[];
	elementPlacements: Readonly<Record<string, ElementPlacement>>;
	continuationFragments: readonly PageFragment[];
	pageCount: number;
	warnings: readonly string[];
	layoutVersion: string;
}

function characterColumns(character: string): number {
	if (/\p{Mark}/u.test(character)) return 0;
	const codePoint = character.codePointAt(0) ?? 0;
	return codePoint >= 0x1100 &&
		(codePoint <= 0x115f ||
			codePoint === 0x2329 ||
			codePoint === 0x232a ||
			(codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
			(codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
			(codePoint >= 0xf900 && codePoint <= 0xfaff) ||
			(codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
			(codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
			(codePoint >= 0xff00 && codePoint <= 0xff60) ||
			(codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
			(codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
			(codePoint >= 0x20000 && codePoint <= 0x3fffd))
		? 2
		: 1;
}

/** Screenplay column width, accounting for combining and full-width Unicode glyphs. */
export function screenplayTextColumns(text: string): number {
	return [...text].reduce((total, character) => total + characterColumns(character), 0);
}

function splitTokenToWidth(token: string, width: number): string[] {
	const chunks: string[] = [];
	let chunk = '';
	let columns = 0;
	for (const character of token) {
		const nextColumns = characterColumns(character);
		if (chunk && columns + nextColumns > width) {
			chunks.push(chunk);
			chunk = '';
			columns = 0;
		}
		chunk += character;
		columns += nextColumns;
	}
	if (chunk || chunks.length === 0) chunks.push(chunk);
	return chunks;
}

function wrapParagraph(text: string, width: number): string[] {
	if (text.length === 0) return [''];
	const words = text
		.trim()
		.split(/\s+/u)
		.flatMap((word) =>
			screenplayTextColumns(word) <= width ? [word] : splitTokenToWidth(word, width)
		);
	const lines: string[] = [];
	let line = '';
	for (const word of words) {
		const candidate = line ? `${line} ${word}` : word;
		if (screenplayTextColumns(candidate) <= width || line.length === 0) {
			line = candidate;
		} else {
			lines.push(line);
			line = word;
		}
	}
	if (line || lines.length === 0) lines.push(line);
	return lines;
}

/** Deterministic, viewport-independent screenplay wrapping. */
export function wrapScreenplayText(text: string, width: number): string[] {
	return text.split(/\r?\n/u).flatMap((paragraph) => wrapParagraph(paragraph, width));
}

export function measureElementLines(
	element: ScreenplayElement,
	layout: ScreenplayLayoutConfig = US_LETTER_LAYOUT
): string[] {
	const text =
		element.type === 'parenthetical' && element.text.length > 0
			? `(${element.text.replace(/^\s*\(|\)\s*$/gu, '').trim()})`
			: element.text;
	return wrapScreenplayText(text, layout.elements[element.type].widthChars);
}

export interface PaginationOptions {
	includeProductionNotes?: boolean;
	includeGeneratedTitlePage?: boolean;
}

function visibleElements(
	document: ScriptDocument,
	options: PaginationOptions
): ScreenplayElement[] {
	return [...document.elements]
		.filter(
			(element) =>
				!element.archived &&
				!element.hidden &&
				(element.type !== 'note' ||
					(options.includeProductionNotes && element.metadata.noteKind === 'production'))
		)
		.sort((a, b) => a.position - b.position);
}

function titlePageElements(
	document: ScriptDocument,
	elements: readonly ScreenplayElement[],
	generateFromMetadata: boolean
): ScreenplayElement[] {
	const fields = elements.filter((element) => element.type === 'title_page_field');
	if (!generateFromMetadata) return fields;
	const hasField = (field: 'title' | 'credit' | 'author') =>
		fields.some(
			(element) => element.type === 'title_page_field' && element.metadata.field === field
		);
	const timestamp = document.createdAt;
	if (!hasField('title') && document.title.trim()) {
		fields.unshift(
			createTitlePageField({
				id: `${document.id}:generated-title`,
				position: -3,
				text: document.title.trim(),
				createdAt: timestamp,
				updatedAt: timestamp,
				metadata: { field: 'title' }
			})
		);
	}
	const author = document.metadata.author?.trim();
	if (author && !hasField('author')) {
		if (!hasField('credit')) {
			fields.push(
				createTitlePageField({
					id: `${document.id}:generated-credit`,
					position: -2,
					text: 'Written by',
					createdAt: timestamp,
					updatedAt: timestamp,
					metadata: { field: 'credit' }
				})
			);
		}
		fields.push(
			createTitlePageField({
				id: `${document.id}:generated-author`,
				position: -1,
				text: author,
				createdAt: timestamp,
				updatedAt: timestamp,
				metadata: { field: 'author' }
			})
		);
	}
	return fields;
}

/**
 * Paginate once for every consumer. MORE and CONT'D are layout fragments and
 * never mutate the canonical screenplay document.
 */
export function paginateDocument(
	document: ScriptDocument,
	layout: ScreenplayLayoutConfig = US_LETTER_LAYOUT,
	options: PaginationOptions = {}
): PaginationResult {
	const elements = visibleElements(document, options);
	const titleFields = titlePageElements(
		document,
		elements,
		options.includeGeneratedTitlePage ?? false
	);
	const body = elements.filter((element) => element.type !== 'title_page_field');
	const mutablePages: Array<{
		number: number;
		kind: 'title' | 'script';
		fragments: PageFragment[];
	}> = [];
	const placements = new Map<string, Set<number>>();
	const continuations: PageFragment[] = [];
	const warnings: string[] = [];
	let usedLines = 0;

	const current = () => mutablePages[mutablePages.length - 1];
	const addPage = (kind: 'title' | 'script' = 'script') => {
		mutablePages.push({ number: mutablePages.length + 1, kind, fragments: [] });
		usedLines = 0;
	};
	const record = (fragment: PageFragment) => {
		current().fragments.push(fragment);
		usedLines += fragment.lineCount;
		const pages = placements.get(fragment.sourceElementId) ?? new Set<number>();
		pages.add(current().number);
		placements.set(fragment.sourceElementId, pages);
		if (fragment.generated !== 'none' || fragment.continuation) continuations.push(fragment);
	};
	const addFragment = (
		element: ScreenplayElement,
		lines: string[],
		options: { generated?: GeneratedFragmentKind; continuation?: boolean; leading?: number } = {}
	) => {
		const generated = options.generated ?? 'none';
		const leading = options.leading ?? layout.elements[element.type].leadingLines;
		const effectiveLeading = current().fragments.length === 0 ? 0 : leading;
		if (effectiveLeading > 0) usedLines += effectiveLeading;
		const elementLayout = layout.elements[element.type];
		const fragment: PageFragment = {
			id: `${element.id}:${current().number}:${current().fragments.length}:${generated}`,
			sourceElementId: element.id,
			type: element.type,
			text: lines.join('\n'),
			lines,
			startLine: usedLines,
			lineCount: lines.length,
			indentPt: elementLayout.indentPt,
			widthPt: elementLayout.widthPt,
			alignment: elementLayout.alignment,
			generated,
			continuation: options.continuation ?? false,
			sceneNumber: element.type === 'scene_heading' ? element.metadata.sceneNumber : null
		};
		record(fragment);
	};

	if (titleFields.length > 0) {
		addPage('title');
		for (const field of titleFields) addFragment(field, measureElementLines(field, layout));
	}
	addPage('script');

	for (let index = 0; index < body.length; index += 1) {
		const element = body[index];
		if (element.type === 'page_break') {
			if (current().fragments.length > 0) addPage();
			continue;
		}

		const lines = measureElementLines(element, layout);
		const leading = layout.elements[element.type].leadingLines;
		const remaining = layout.linesPerPage - usedLines;
		const next = body[index + 1];
		let nextMinimum = next ? Math.min(2, measureElementLines(next, layout).length) : 0;
		if (element.type === 'character' && next?.type === 'parenthetical') {
			const dialogueAfterParenthetical = body[index + 2];
			nextMinimum = Math.min(2, measureElementLines(next, layout).length);
			if (dialogueAfterParenthetical?.type === 'dialogue') {
				nextMinimum += Math.min(2, measureElementLines(dialogueAfterParenthetical, layout).length);
			}
		}
		const keepWithNext = element.type === 'scene_heading' || element.type === 'character';
		if (keepWithNext && remaining < leading + lines.length + nextMinimum) addPage();

		if (element.type === 'dialogue' && usedLines + leading + lines.length > layout.linesPerPage) {
			let offset = 0;
			let continuation = false;
			const cue = [...body]
				.slice(0, index)
				.reverse()
				.find((candidate) => candidate.type === 'character');
			while (offset < lines.length) {
				if (continuation && cue?.type === 'character') {
					const cueText = `${cue.text.replace(/\s*\(CONT'D\)\s*$/iu, '')} (CONT'D)`;
					addFragment(cue, [cueText], { generated: 'continued_character', continuation: true });
				}
				const room = layout.linesPerPage - usedLines;
				const left = lines.length - offset;
				const willContinue = left > room;
				if (willContinue && room < 2) {
					addPage();
					continue;
				}
				const take = Math.max(1, Math.min(left, willContinue ? room - 1 : room));
				addFragment(element, lines.slice(offset, offset + take), {
					continuation,
					leading: continuation ? 0 : leading
				});
				offset += take;
				if (offset < lines.length) {
					addFragment(element, ['(MORE)'], {
						generated: 'more',
						continuation: true,
						leading: 0
					});
					addPage();
					continuation = true;
				}
			}
			continue;
		}

		if (usedLines + leading + lines.length > layout.linesPerPage) {
			if (leading + lines.length <= layout.linesPerPage) {
				addPage();
				addFragment(element, lines);
				continue;
			}

			let offset = 0;
			while (offset < lines.length) {
				const fragmentLeading = offset === 0 ? leading : 0;
				let room = layout.linesPerPage - usedLines - fragmentLeading;
				if (room <= 0) {
					addPage();
					room = layout.linesPerPage;
				}
				const take = Math.max(1, Math.min(lines.length - offset, room));
				addFragment(element, lines.slice(offset, offset + take), {
					continuation: offset > 0,
					leading: fragmentLeading
				});
				offset += take;
				if (offset < lines.length) addPage();
			}
			continue;
		}
		addFragment(element, lines);
	}

	if (mutablePages.length > 1 && current().fragments.length === 0) mutablePages.pop();
	const elementPlacements = Object.fromEntries(
		[...placements.entries()].map(([elementId, pageNumbers]) => [
			elementId,
			{ elementId, pageNumbers: [...pageNumbers] }
		])
	);
	return {
		pages: mutablePages,
		elementPlacements,
		continuationFragments: continuations,
		pageCount: mutablePages.length,
		warnings,
		layoutVersion: layout.layoutVersion
	};
}

export const LINES_PER_PAGE = US_LETTER_LAYOUT.linesPerPage;

export function estimateElementLines(element: ScreenplayElement): number {
	return measureElementLines(element).length + US_LETTER_LAYOUT.elements[element.type].leadingLines;
}

export function estimateTotalLines(document: ScriptDocument): number {
	return visibleElements(document, {}).reduce(
		(total, element) => total + estimateElementLines(element),
		0
	);
}

export function estimatePageCount(document: ScriptDocument): number {
	return paginateDocument(document).pageCount;
}

export function estimateElementPages(document: ScriptDocument): Map<string, number> {
	const result = paginateDocument(document);
	return new Map(
		Object.values(result.elementPlacements).map((placement) => [
			placement.elementId,
			placement.pageNumbers[0] ?? 1
		])
	);
}
