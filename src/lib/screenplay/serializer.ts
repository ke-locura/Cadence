import type { TitlePageFieldName } from './constants';
import { formatCharacterCue } from './characters';
import { isTitlePageField, sortElementsByPosition } from './guards';
import type { ScreenplayElement, ScriptDocument } from './types';

const TITLE_KEYS: Record<TitlePageFieldName, string> = {
	title: 'Title',
	credit: 'Credit',
	author: 'Author',
	source: 'Source',
	draft_date: 'Draft date',
	contact: 'Contact',
	copyright: 'Copyright',
	custom: 'Custom'
};

function serializeElementBody(element: ScreenplayElement): string[] {
	switch (element.type) {
		case 'scene_heading':
			return ['', element.text.trim().toUpperCase()];
		case 'action':
			return ['', element.text];
		case 'character':
			return ['', formatCharacterCue(element.metadata.name, element.metadata.extension)];
		case 'parenthetical':
			return [`(${element.text.replace(/^\(|\)$/g, '').trim()})`];
		case 'dialogue':
			return [element.text];
		case 'transition':
			return ['', `> ${element.text.trim().toUpperCase()}`];
		case 'shot':
			return ['', `!SHOT: ${element.text.trim().toUpperCase()}`];
		// Fountain's native centred form.
		case 'centered':
			return ['', `> ${element.text.trim()} <`];
		// Fountain marks each lyric line with a leading tilde.
		case 'lyrics':
			return ['', ...element.text.split(/\n/u).map((line) => `~${line.trimEnd()}`)];
		/*
		 * Sections are Fountain's own `#`, deeper levels adding hashes.
		 *
		 * Offset by one so a single `#` stays reserved for `act_break`, which has no
		 * syntax of its own in Fountain. Depth one becomes `##`. The parser reads
		 * the same rule back, so both elements survive the round trip.
		 */
		case 'section':
			return ['', `${'#'.repeat(element.metadata.depth + 1)} ${element.text.trim()}`.trimEnd()];
		case 'note':
			return ['', `[[${element.text.trim()}]]`];
		case 'act_break':
			return ['', `# ${element.metadata.label ?? element.text ?? 'ACT'}`.trimEnd()];
		case 'page_break':
			return ['', '==='];
		case 'title_page_field':
			return [];
	}
}

/**
 * Serialize the canonical document to Fountain. Title-page fields are emitted
 * as the Fountain key/value header block; body elements follow standard
 * Fountain spacing so the output re-parses to the same structure.
 */
export function serializeToFountain(document: ScriptDocument): string {
	const ordered = sortElementsByPosition(document.elements);
	const titleLines: string[] = [];
	for (const element of ordered) {
		if (!isTitlePageField(element)) continue;
		const key =
			element.metadata.field === 'custom'
				? (element.metadata.label ?? 'Custom')
				: TITLE_KEYS[element.metadata.field];
		titleLines.push(`${key}: ${element.text.trim()}`);
	}

	const bodyLines: string[] = [];
	for (const element of ordered) {
		if (isTitlePageField(element)) continue;
		bodyLines.push(...serializeElementBody(element));
	}

	const header = titleLines.length > 0 ? `${titleLines.join('\n')}\n` : '';
	const body = bodyLines
		.join('\n')
		.replace(/^\n+/, '')
		.replace(/\n{3,}/g, '\n\n');
	return `${header}${header ? '\n' : ''}${body}\n`.replace(/\n{3,}/g, '\n\n');
}

/** Serialize the canonical document to pretty-printed JSON. */
export function serializeToJson(document: ScriptDocument): string {
	return JSON.stringify(document, null, 2);
}
