import type { TitlePageFieldName } from './constants';
import { parseCharacterCue } from './characters';
import {
	createAction,
	createActBreak,
	createCharacterCue,
	createDialogue,
	createCentered,
	createLyrics,
	createNote,
	createSection,
	createPageBreak,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createShot,
	createTitlePageField,
	createTransition
} from './factories';
import { parseSceneHeading, hasScenePrefix } from './scene-heading';
import { scriptDocumentSchema } from './schemas';
import type { ScreenplayElement, ScriptDocument } from './types';
import { generateId } from '$lib/util/id';

const TITLE_KEY_MAP: Record<string, TitlePageFieldName> = {
	title: 'title',
	credit: 'credit',
	author: 'author',
	authors: 'author',
	source: 'source',
	'draft date': 'draft_date',
	contact: 'contact',
	copyright: 'copyright'
};

function isUpperCaseCue(line: string): boolean {
	if (!/[A-Z]/.test(line)) return false;
	if (line !== line.toUpperCase()) return false;
	return /^[A-Z0-9 .,'()\-/]+$/.test(line.trim());
}

interface TitleParseResult {
	fields: Array<{ field: TitlePageFieldName; label: string | null; text: string }>;
	bodyStart: number;
}

function parseTitlePage(lines: string[]): TitleParseResult {
	const fields: TitleParseResult['fields'] = [];
	let index = 0;
	const keyPattern = /^([A-Za-z][A-Za-z ]*):\s?(.*)$/;

	while (index < lines.length) {
		const line = lines[index];
		if (line.trim().length === 0) break;
		const match = line.match(keyPattern);
		if (!match) break;
		const rawKey = match[1].trim().toLowerCase();
		const mapped = TITLE_KEY_MAP[rawKey];
		fields.push({
			field: mapped ?? 'custom',
			label: mapped ? null : match[1].trim(),
			text: match[2].trim()
		});
		index += 1;
	}

	if (fields.length === 0) return { fields: [], bodyStart: 0 };
	while (index < lines.length && lines[index].trim().length === 0) index += 1;
	return { fields, bodyStart: index };
}

function groupBlocks(lines: string[]): string[][] {
	const blocks: string[][] = [];
	let current: string[] = [];
	for (const line of lines) {
		if (line.trim().length === 0) {
			if (current.length > 0) blocks.push(current);
			current = [];
		} else {
			current.push(line);
		}
	}
	if (current.length > 0) blocks.push(current);
	return blocks;
}

export interface FountainParseOptions {
	projectId?: string;
	title?: string;
	id?: string;
}

/**
 * Parse a basic Fountain screenplay into the canonical document model. Supports
 * the structure Cadence emits: title page, scene headings, action, character
 * cues, parentheticals, dialogue, transitions, notes, act breaks and page
 * breaks. It links scenes and characters as it goes.
 */
export function parseFountain(source: string, options: FountainParseOptions = {}): ScriptDocument {
	const lines = source.replace(/\r\n?/g, '\n').split('\n');
	const { fields, bodyStart } = parseTitlePage(lines);
	const blocks = groupBlocks(lines.slice(bodyStart));

	const elements: ScreenplayElement[] = [];
	let position = 0;
	let currentSceneId: string | null = null;
	const characterIds = new Map<string, string>();

	function characterId(name: string): string {
		const key = name.toUpperCase();
		let id = characterIds.get(key);
		if (!id) {
			id = generateId();
			characterIds.set(key, id);
		}
		return id;
	}

	for (const field of fields) {
		elements.push(
			createTitlePageField({
				position: position++,
				text: field.text,
				metadata: { field: field.field, label: field.label }
			})
		);
	}

	for (const block of blocks) {
		const first = block[0];
		const firstTrim = first.trim();
		const upper = firstTrim.toUpperCase();

		if (block.length === 1 && /^={3,}$/.test(firstTrim)) {
			elements.push(createPageBreak({ position: position++, sceneId: currentSceneId }));
			continue;
		}
		if (/^!SHOT:\s*/iu.test(firstTrim)) {
			elements.push(
				createShot({
					position: position++,
					sceneId: currentSceneId,
					text: firstTrim
						.replace(/^!SHOT:\s*/iu, '')
						.trim()
						.toUpperCase()
				})
			);
			for (const line of block.slice(1)) {
				elements.push(
					createAction({ position: position++, sceneId: currentSceneId, text: line.trim() })
				);
			}
			continue;
		}
		/*
		 * `>` is two things in Fountain and the closing `<` is what separates them:
		 * `> TEXT <` is centred text, `> TEXT` is a transition. Reading both as a
		 * transition, which is what this did before centred text existed, silently
		 * turned every centred line into one.
		 */
		if (firstTrim.startsWith('>')) {
			const centred = /<\s*$/.test(firstTrim);
			const text = firstTrim.replace(/^>\s*/, '').replace(/\s*<$/, '').trim();
			elements.push(
				centred
					? createCentered({ position: position++, sceneId: currentSceneId, text })
					: createTransition({
							position: position++,
							sceneId: currentSceneId,
							text: text.toUpperCase()
						})
			);
			continue;
		}
		// A run of lines each marked with a tilde is a lyric block.
		if (firstTrim.startsWith('~')) {
			const text = block.map((line) => line.trim().replace(/^~/, '')).join('\n');
			elements.push(createLyrics({ position: position++, sceneId: currentSceneId, text }));
			continue;
		}
		if (block.length === 1 && isUpperCaseCue(firstTrim) && /TO:$/.test(upper)) {
			elements.push(
				createTransition({ position: position++, sceneId: currentSceneId, text: upper })
			);
			continue;
		}
		/*
		 * Fountain has one syntax here and Cadence has two elements behind it.
		 *
		 * Fountain's `#` is a section heading, and Cadence has two elements behind
		 * it: `section`, which is writer-only, and `act_break`, which is production
		 * information that prints and has nowhere else to go in Fountain.
		 *
		 * Depth disambiguates them rather than a guess at the wording. A single `#`
		 * is an act break, `##` and deeper are sections, and the serializer emits
		 * them that way, so both survive a round trip instead of one of them being
		 * read back as the other.
		 */
		if (firstTrim.startsWith('#')) {
			const hashes = /^#+/.exec(firstTrim)?.[0].length ?? 1;
			const label = firstTrim.replace(/^#+\s*/, '').trim();
			if (hashes === 1) {
				elements.push(
					createActBreak({
						position: position++,
						sceneId: currentSceneId,
						text: label,
						metadata: { label: label || null }
					})
				);
			} else {
				elements.push(
					createSection({
						position: position++,
						sceneId: currentSceneId,
						text: label,
						metadata: { depth: Math.min(3, Math.max(1, hashes - 1)) as 1 | 2 | 3 }
					})
				);
			}
			continue;
		}
		if (block.length === 1 && /^\[\[.*\]\]$/.test(firstTrim)) {
			elements.push(
				createNote({
					position: position++,
					sceneId: currentSceneId,
					text: firstTrim.replace(/^\[\[|\]\]$/g, '').trim()
				})
			);
			continue;
		}
		if (hasScenePrefix(firstTrim) || (firstTrim.startsWith('.') && !firstTrim.startsWith('..'))) {
			const headingText = firstTrim.startsWith('.') ? firstTrim.slice(1).trim() : upper;
			const parsed = parseSceneHeading(headingText);
			currentSceneId = generateId();
			elements.push(
				createSceneHeading({
					position: position++,
					sceneId: currentSceneId,
					text: headingText,
					metadata: {
						interiorExterior: parsed.interiorExterior,
						location: parsed.location,
						timeOfDay: parsed.timeOfDay,
						sceneNumber: null
					}
				})
			);
			continue;
		}
		if (block.length > 1 && isUpperCaseCue(firstTrim)) {
			const parsedCue = parseCharacterCue(firstTrim);
			const id = characterId(parsedCue.name);
			elements.push(
				createCharacterCue({
					position: position++,
					sceneId: currentSceneId,
					characterId: id,
					metadata: { name: parsedCue.name, extension: parsedCue.extension }
				})
			);
			for (const line of block.slice(1)) {
				const trimmed = line.trim();
				if (/^\(.*\)$/.test(trimmed)) {
					elements.push(
						createParenthetical({
							position: position++,
							sceneId: currentSceneId,
							characterId: id,
							text: trimmed.replace(/^\(|\)$/g, '').trim()
						})
					);
				} else {
					elements.push(
						createDialogue({
							position: position++,
							sceneId: currentSceneId,
							characterId: id,
							text: trimmed
						})
					);
				}
			}
			continue;
		}

		for (const line of block) {
			elements.push(
				createAction({ position: position++, sceneId: currentSceneId, text: line.trim() })
			);
		}
	}

	return createScriptDocument({
		id: options.id,
		projectId: options.projectId,
		title: options.title ?? fields.find((f) => f.field === 'title')?.text ?? 'Imported Screenplay',
		elements,
		metadata: {
			author: fields.find((field) => field.field === 'author')?.text.trim() || null
		}
	});
}

export type ImportResult = { ok: true; document: ScriptDocument } | { ok: false; error: string };

/** Validate and import a canonical document from JSON, never mutating on failure. */
export function importJsonDocument(raw: string): ImportResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return { ok: false, error: 'The file is not valid JSON.' };
	}
	const result = scriptDocumentSchema.safeParse(parsed);
	if (!result.success) {
		const first = result.error.issues[0];
		return {
			ok: false,
			error: first
				? `Invalid screenplay document: ${first.message}`
				: 'Invalid screenplay document.'
		};
	}
	return { ok: true, document: result.data };
}

/** Import a Fountain screenplay, guarding against empty input. */
export function importFountainDocument(
	raw: string,
	options: FountainParseOptions = {}
): ImportResult {
	if (raw.trim().length === 0) {
		return { ok: false, error: 'The Fountain file is empty.' };
	}
	const document = parseFountain(raw, options);
	if (document.elements.length === 0) {
		return { ok: false, error: 'No screenplay content was found in the file.' };
	}
	const result = scriptDocumentSchema.safeParse(document);
	if (!result.success) {
		return { ok: false, error: 'The imported screenplay could not be validated.' };
	}
	return { ok: true, document: result.data };
}
