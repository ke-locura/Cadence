import { formatCharacterCue } from './characters';
import { createAction, createScriptDocument } from './factories';
import { scriptDocumentSchema } from './schemas';
import type { ScreenplayElement, ScriptDocument } from './types';

export interface PlainTextImportOptions {
	id?: string;
	projectId?: string;
	title?: string;
}

export type PlainTextImportResult =
	{ ok: true; document: ScriptDocument } | { ok: false; error: string };

function parenthetical(text: string): string {
	return `(${text.trim().replace(/^\(+|\)+$/gu, '')})`;
}

function plainElement(element: ScreenplayElement): string | null {
	switch (element.type) {
		case 'scene_heading':
		case 'transition':
		case 'shot':
			return element.text.trim().toUpperCase();
		case 'action':
			return element.text;
		case 'character':
			return `                    ${formatCharacterCue(element.metadata.name, element.metadata.extension)}`;
		case 'parenthetical':
			return `               ${parenthetical(element.text)}`;
		case 'dialogue':
			return `          ${element.text.replace(/\n/gu, '\n          ')}`;
		/* Centred within the 60-character action measure. */
		case 'centered': {
			const line = element.text.trim();
			const pad = Math.max(0, Math.floor((60 - line.length) / 2));
			return `${' '.repeat(pad)}${line}`;
		}
		/* Lyrics keep their line breaks and sit on the dialogue indent. */
		case 'lyrics':
			return `          ${element.text.replace(/\n/gu, '\n          ')}`;
		case 'section':
			return element.text.trim().toUpperCase();
		case 'note':
			return `[[${element.text.trim()}]]`;
		case 'act_break':
			return (element.metadata.label ?? element.text).trim().toUpperCase();
		case 'page_break':
			return '\f';
		case 'title_page_field':
			return null;
	}
}

/** Export a readable, dependency-free text representation of the screenplay. */
export function serializeToPlainText(document: ScriptDocument): string {
	const ordered = [...document.elements]
		.filter((element) => !element.hidden && !element.archived)
		.sort((a, b) => a.position - b.position);
	const titleLines = ordered
		.filter((element) => element.type === 'title_page_field')
		.map((element) => {
			const label =
				element.metadata.field === 'custom'
					? (element.metadata.label ?? 'Custom')
					: element.metadata.field.replace(/_/gu, ' ');
			return `${label.replace(/^./u, (first) => first.toUpperCase())}: ${element.text}`;
		});
	const body = ordered
		.map(plainElement)
		.filter((value): value is string => value !== null)
		.join('\n\n');
	return `${titleLines.join('\n')}${titleLines.length > 0 && body ? '\n\n' : ''}${body}\n`;
}

/** Import plain text deliberately as Action paragraphs, without screenplay-type guessing. */
export function importPlainTextDocument(
	raw: string,
	options: PlainTextImportOptions = {}
): PlainTextImportResult {
	const normalized = raw.replace(/\r\n?/gu, '\n').trim();
	if (normalized.length === 0) return { ok: false, error: 'The plain-text file is empty.' };
	const paragraphs = normalized
		.split(/\n[\t ]*\n+/gu)
		.map((paragraph) => paragraph.trim())
		.filter(Boolean);
	if (paragraphs.length === 0) {
		return { ok: false, error: 'No text paragraphs were found in the file.' };
	}
	const document = createScriptDocument({
		id: options.id,
		projectId: options.projectId,
		title: options.title ?? 'Imported Plain Text',
		elements: paragraphs.map((text, position) => createAction({ position, text }))
	});
	const result = scriptDocumentSchema.safeParse(document);
	if (!result.success) {
		return { ok: false, error: 'The imported plain-text screenplay could not be validated.' };
	}
	return { ok: true, document: result.data };
}
