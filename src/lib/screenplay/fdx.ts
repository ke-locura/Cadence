import { formatCharacterCue, parseCharacterCue } from './characters';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createCentered,
	createLyrics,
	createSection,
	createShot,
	createTitlePageField,
	createTransition
} from './factories';
import { parseSceneHeading } from './scene-heading';
import { scriptDocumentSchema } from './schemas';
import { TITLE_PAGE_FIELDS, type TitlePageFieldName } from './constants';
import type { ScreenplayElement, ScriptDocument, TitlePageFieldElement } from './types';
import { generateId } from '$lib/util/id';

const FDX_PARAGRAPH_TYPES = {
	scene_heading: 'Scene Heading',
	action: 'Action',
	character: 'Character',
	dialogue: 'Dialogue',
	parenthetical: 'Parenthetical',
	transition: 'Transition',
	shot: 'Shot',
	/*
	 * Final Draft's own names for these three.
	 *
	 * "Lyrics" and "Centered" are real FDX paragraph types, so they map one to
	 * one. "Section Heading" is Final Draft's structural heading and is the
	 * closest legitimate home for a section: like ours it organises the document
	 * rather than printing as script.
	 */
	centered: 'Centered',
	lyrics: 'Lyrics',
	section: 'Section Heading'
} as const;

type FdxElementType = keyof typeof FDX_PARAGRAPH_TYPES;

const TITLE_FIELD_TYPES: Partial<Record<TitlePageFieldName, string>> = {
	title: 'Title',
	credit: 'Credit',
	author: 'Author',
	source: 'Source',
	draft_date: 'Draft Date',
	contact: 'Contact',
	copyright: 'Copyright'
};

const TITLE_TYPE_FIELDS = new Map(
	Object.entries(TITLE_FIELD_TYPES).map(([field, type]) => [
		type?.toLowerCase(),
		field as TitlePageFieldName
	])
);

const TITLE_FIELD_SET = new Set<string>(TITLE_PAGE_FIELDS);

interface XmlNode {
	name: string;
	attributes: Record<string, string>;
	children: Array<XmlNode | string>;
}

export interface FdxParseOptions {
	id?: string;
	projectId?: string;
	title?: string;
}

export type FdxImportResult = { ok: true; document: ScriptDocument } | { ok: false; error: string };

function xmlName(name: string): string {
	const separator = name.lastIndexOf(':');
	return (separator === -1 ? name : name.slice(separator + 1)).toLowerCase();
}

function attribute(node: XmlNode, name: string): string | undefined {
	const key = Object.keys(node.attributes).find(
		(candidate) => candidate.toLowerCase() === name.toLowerCase()
	);
	return key === undefined ? undefined : node.attributes[key];
}

function directChild(node: XmlNode, name: string): XmlNode | undefined {
	const expected = name.toLowerCase();
	return node.children.find(
		(child): child is XmlNode => typeof child !== 'string' && xmlName(child.name) === expected
	);
}

function descendants(node: XmlNode, name: string): XmlNode[] {
	const expected = name.toLowerCase();
	const matches: XmlNode[] = [];
	for (const child of node.children) {
		if (typeof child === 'string') continue;
		if (xmlName(child.name) === expected) matches.push(child);
		matches.push(...descendants(child, name));
	}
	return matches;
}

function nodeText(node: XmlNode): string {
	return node.children
		.map((child) => (typeof child === 'string' ? child : nodeText(child)))
		.join('');
}

function paragraphText(paragraph: XmlNode): string {
	return descendants(paragraph, 'text').map(nodeText).join('');
}

function isXmlCharacter(codePoint: number): boolean {
	return (
		codePoint === 0x09 ||
		codePoint === 0x0a ||
		codePoint === 0x0d ||
		(codePoint >= 0x20 && codePoint <= 0xd7ff) ||
		(codePoint >= 0xe000 && codePoint <= 0xfffd) ||
		(codePoint >= 0x10000 && codePoint <= 0x10ffff)
	);
}

function decodeXmlEntities(value: string): string {
	let decoded = '';
	let cursor = 0;
	while (cursor < value.length) {
		const ampersand = value.indexOf('&', cursor);
		if (ampersand === -1) {
			decoded += value.slice(cursor);
			break;
		}
		decoded += value.slice(cursor, ampersand);
		const semicolon = value.indexOf(';', ampersand + 1);
		if (semicolon === -1) throw new Error('Unescaped ampersand in XML text.');
		const entity = value.slice(ampersand + 1, semicolon);
		let replacement: string;
		switch (entity) {
			case 'amp':
				replacement = '&';
				break;
			case 'lt':
				replacement = '<';
				break;
			case 'gt':
				replacement = '>';
				break;
			case 'quot':
				replacement = '"';
				break;
			case 'apos':
				replacement = "'";
				break;
			default: {
				const numeric = entity.match(/^#(x[0-9a-f]+|[0-9]+)$/iu);
				if (!numeric) throw new Error(`Unsupported XML entity: &${entity};`);
				const hexadecimal = numeric[1].toLowerCase().startsWith('x');
				const digits = hexadecimal ? numeric[1].slice(1) : numeric[1];
				const codePoint = Number.parseInt(digits, hexadecimal ? 16 : 10);
				if (!Number.isSafeInteger(codePoint) || !isXmlCharacter(codePoint)) {
					throw new Error(`Invalid XML character reference: &${entity};`);
				}
				replacement = String.fromCodePoint(codePoint);
				break;
			}
		}
		decoded += replacement;
		cursor = semicolon + 1;
	}
	return decoded;
}

function findTagEnd(source: string, start: number): number {
	let quote: '"' | "'" | null = null;
	for (let index = start; index < source.length; index += 1) {
		const character = source[index];
		if (quote) {
			if (character === quote) quote = null;
			continue;
		}
		if (character === '"' || character === "'") quote = character;
		else if (character === '>') return index;
	}
	return -1;
}

function parseOpeningTag(raw: string): {
	name: string;
	attributes: Record<string, string>;
	selfClosing: boolean;
} {
	const selfClosing = /\/\s*$/u.test(raw);
	const body = selfClosing ? raw.replace(/\/\s*$/u, '') : raw;
	const nameMatch = body.match(/^\s*([A-Za-z_][A-Za-z0-9_.:-]*)/u);
	if (!nameMatch) throw new Error('Invalid XML opening tag.');
	const name = nameMatch[1];
	const attributes: Record<string, string> = {};
	let remainder = body.slice(nameMatch[0].length);

	while (remainder.trim().length > 0) {
		const match = remainder.match(/^\s+([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/u);
		if (!match) throw new Error(`Invalid XML attribute on <${name}>.`);
		attributes[match[1]] = decodeXmlEntities(match[2] ?? match[3] ?? '');
		remainder = remainder.slice(match[0].length);
	}
	return { name, attributes, selfClosing };
}

/** Parse the small, regular XML subset used by FDX without executing DTDs or external entities. */
function parseXml(source: string): XmlNode {
	if (/<!DOCTYPE|<!ENTITY/iu.test(source)) {
		throw new Error('DTD and entity declarations are not supported in FDX files.');
	}

	const roots: XmlNode[] = [];
	const stack: XmlNode[] = [];
	let index = 0;
	while (index < source.length) {
		if (source[index] !== '<') {
			const next = source.indexOf('<', index);
			const end = next === -1 ? source.length : next;
			const text = decodeXmlEntities(source.slice(index, end));
			if (stack.length > 0) stack[stack.length - 1].children.push(text);
			else if (text.trim().length > 0) throw new Error('Text is not allowed outside the XML root.');
			index = end;
			continue;
		}

		if (source.startsWith('<!--', index)) {
			const end = source.indexOf('-->', index + 4);
			if (end === -1) throw new Error('Unclosed XML comment.');
			index = end + 3;
			continue;
		}
		if (source.startsWith('<?', index)) {
			const end = source.indexOf('?>', index + 2);
			if (end === -1) throw new Error('Unclosed XML processing instruction.');
			index = end + 2;
			continue;
		}
		if (source.startsWith('<![CDATA[', index)) {
			const end = source.indexOf(']]>', index + 9);
			if (end === -1) throw new Error('Unclosed CDATA section.');
			if (stack.length === 0) throw new Error('CDATA is not allowed outside the XML root.');
			stack[stack.length - 1].children.push(source.slice(index + 9, end));
			index = end + 3;
			continue;
		}
		if (source.startsWith('<!', index)) throw new Error('Unsupported XML declaration.');

		const tagEnd = findTagEnd(source, index + 1);
		if (tagEnd === -1) throw new Error('Unclosed XML tag.');
		const rawTag = source.slice(index + 1, tagEnd);
		if (/^\s*\//u.test(rawTag)) {
			const closeMatch = rawTag.match(/^\s*\/\s*([A-Za-z_][A-Za-z0-9_.:-]*)\s*$/u);
			if (!closeMatch) throw new Error('Invalid XML closing tag.');
			const open = stack.pop();
			if (!open || open.name !== closeMatch[1]) {
				throw new Error(`Mismatched XML closing tag: </${closeMatch[1]}>.`);
			}
		} else {
			const parsed = parseOpeningTag(rawTag);
			const node: XmlNode = {
				name: parsed.name,
				attributes: parsed.attributes,
				children: []
			};
			const parent = stack[stack.length - 1];
			if (parent) parent.children.push(node);
			else roots.push(node);
			if (!parsed.selfClosing) stack.push(node);
		}
		index = tagEnd + 1;
	}

	if (stack.length > 0) throw new Error(`Unclosed XML tag: <${stack[stack.length - 1].name}>.`);
	if (roots.length !== 1) throw new Error('FDX must contain exactly one XML root element.');
	return roots[0];
}

function escapeXmlText(value: string): string {
	return value.replace(/[&<>]/gu, (character) => {
		if (character === '&') return '&amp;';
		if (character === '<') return '&lt;';
		return '&gt;';
	});
}

function escapeXmlAttribute(value: string): string {
	return escapeXmlText(value).replace(/["']/gu, (character) =>
		character === '"' ? '&quot;' : '&apos;'
	);
}

function normalizeParenthetical(text: string): string {
	return `(${text.trim().replace(/^\(+|\)+$/gu, '')})`;
}

function fdxElementText(element: ScreenplayElement): string {
	switch (element.type) {
		case 'scene_heading':
		case 'transition':
		case 'shot':
			return element.text.trim().toUpperCase();
		case 'character':
			return formatCharacterCue(element.metadata.name, element.metadata.extension);
		case 'parenthetical':
			return normalizeParenthetical(element.text);
		default:
			return element.text;
	}
}

function serializeParagraph(element: ScreenplayElement): string | null {
	if (!(element.type in FDX_PARAGRAPH_TYPES)) return null;
	const type = element.type as FdxElementType;
	const number =
		type === 'scene_heading' && element.type === 'scene_heading' && element.metadata.sceneNumber
			? ` Number="${escapeXmlAttribute(element.metadata.sceneNumber)}"`
			: '';
	return `    <Paragraph Type="${FDX_PARAGRAPH_TYPES[type]}"${number}>\n      <Text>${escapeXmlText(fdxElementText(element))}</Text>\n    </Paragraph>`;
}

function titleFieldsForExport(document: ScriptDocument): TitlePageFieldElement[] {
	const fields = document.elements
		.filter((element): element is TitlePageFieldElement => element.type === 'title_page_field')
		.sort((a, b) => a.position - b.position);
	const hasTitle = fields.some((field) => field.metadata.field === 'title');
	const hasAuthor = fields.some((field) => field.metadata.field === 'author');
	let position = fields.length;
	const additions: TitlePageFieldElement[] = [];
	if (!hasTitle && document.title.trim()) {
		additions.push(
			createTitlePageField({
				position: position++,
				text: document.title.trim(),
				metadata: { field: 'title' }
			})
		);
	}
	if (!hasAuthor && document.metadata.author?.trim()) {
		additions.push(
			createTitlePageField({
				position,
				text: document.metadata.author.trim(),
				metadata: { field: 'author' }
			})
		);
	}
	return [...fields, ...additions];
}

function serializeTitlePage(document: ScriptDocument): string {
	const fields = titleFieldsForExport(document);
	if (fields.length === 0) return '';
	const paragraphs = fields
		.map((field) => {
			const fieldName = field.metadata.field;
			const semanticType = TITLE_FIELD_TYPES[fieldName] ?? 'General';
			const alignment = fieldName === 'contact' || fieldName === 'copyright' ? 'Left' : 'Center';
			const label = field.metadata.label
				? ` CadenceLabel="${escapeXmlAttribute(field.metadata.label)}"`
				: '';
			return `      <Paragraph Type="General" Alignment="${alignment}" CadenceField="${fieldName}" CadenceType="${semanticType}"${label}>\n        <Text>${escapeXmlText(field.text)}</Text>\n      </Paragraph>`;
		})
		.join('\n');
	return `\n  <TitlePage>\n    <Content>\n${paragraphs}\n    </Content>\n  </TitlePage>`;
}

/** Serialize Cadence's supported screenplay elements to Final Draft's XML-based FDX format. */
export function serializeToFdx(document: ScriptDocument): string {
	const paragraphs = [...document.elements]
		.filter(
			(element) => !element.hidden && !element.archived && element.type !== 'title_page_field'
		)
		.sort((a, b) => a.position - b.position)
		.map(serializeParagraph)
		.filter((paragraph): paragraph is string => paragraph !== null)
		.join('\n');
	const content = paragraphs ? `\n${paragraphs}\n  ` : '';
	return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<FinalDraft DocumentType="Script" Template="No" Version="3">\n  <Content>${content}</Content>${serializeTitlePage(document)}\n</FinalDraft>\n`;
}

function fdxType(rawType: string): FdxElementType | 'action' {
	const normalized = rawType.trim().toLowerCase().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ');
	switch (normalized) {
		case 'scene heading':
			return 'scene_heading';
		case 'character':
			return 'character';
		case 'dialogue':
			return 'dialogue';
		case 'parenthetical':
			return 'parenthetical';
		case 'transition':
			return 'transition';
		case 'shot':
			return 'shot';
		default:
			return 'action';
	}
}

function explicitTitleField(paragraph: XmlNode): TitlePageFieldName | null {
	const cadenceField = attribute(paragraph, 'CadenceField');
	if (cadenceField && TITLE_FIELD_SET.has(cadenceField.toLowerCase())) {
		return cadenceField.toLowerCase() as TitlePageFieldName;
	}
	const cadenceType = attribute(paragraph, 'CadenceType');
	const rawType = cadenceType ?? attribute(paragraph, 'Type');
	if (!rawType) return null;
	return TITLE_TYPE_FIELDS.get(rawType.trim().toLowerCase()) ?? null;
}

function parseTitleFields(root: XmlNode): TitlePageFieldElement[] {
	const titlePage = directChild(root, 'TitlePage');
	const content = titlePage ? directChild(titlePage, 'Content') : undefined;
	if (!content) return [];
	const paragraphs = descendants(content, 'Paragraph')
		.map((paragraph) => ({ paragraph, text: paragraphText(paragraph).trim() }))
		.filter((entry) => entry.text.length > 0);
	const explicit = paragraphs.filter((entry) => explicitTitleField(entry.paragraph) !== null);
	const selected = explicit.length > 0 ? explicit : paragraphs.slice(0, 1);
	return selected.map((entry, position) => {
		const field = explicitTitleField(entry.paragraph) ?? 'title';
		return createTitlePageField({
			position,
			text: entry.text,
			metadata: {
				field,
				label: field === 'custom' ? (attribute(entry.paragraph, 'CadenceLabel') ?? null) : null
			}
		});
	});
}

/** Parse an FDX document. Call importFdxDocument for guarded user-file handling. */
export function parseFdx(source: string, options: FdxParseOptions = {}): ScriptDocument {
	const root = parseXml(source);
	if (xmlName(root.name) !== 'finaldraft') throw new Error('The XML root is not FinalDraft.');
	const documentType = attribute(root, 'DocumentType');
	if (documentType && documentType.toLowerCase() !== 'script') {
		throw new Error('The Final Draft document is not a script.');
	}
	const content = directChild(root, 'Content');
	if (!content) throw new Error('The Final Draft document has no script content.');

	const titleFields = parseTitleFields(root);
	const elements: ScreenplayElement[] = [...titleFields];
	let position = elements.length;
	let currentSceneId: string | null = null;
	let currentCharacterId: string | null = null;
	const characterIds = new Map<string, string>();

	for (const paragraph of descendants(content, 'Paragraph')) {
		const text = paragraphText(paragraph).trim();
		if (text.length === 0) continue;
		const type = fdxType(attribute(paragraph, 'Type') ?? 'Action');
		switch (type) {
			case 'scene_heading': {
				const heading = text.toUpperCase();
				const parsed = parseSceneHeading(heading);
				currentSceneId = generateId();
				currentCharacterId = null;
				elements.push(
					createSceneHeading({
						position: position++,
						text: heading,
						sceneId: currentSceneId,
						metadata: {
							interiorExterior: parsed.interiorExterior,
							location: parsed.location,
							timeOfDay: parsed.timeOfDay,
							sceneNumber: attribute(paragraph, 'Number')?.trim() || null,
							sceneNumberLocked: Boolean(attribute(paragraph, 'Number')?.trim())
						}
					})
				);
				break;
			}
			case 'character': {
				const cue = parseCharacterCue(text);
				if (!cue.name) {
					elements.push(createAction({ position: position++, text, sceneId: currentSceneId }));
					break;
				}
				const key = cue.name.toUpperCase();
				currentCharacterId = characterIds.get(key) ?? generateId();
				characterIds.set(key, currentCharacterId);
				elements.push(
					createCharacterCue({
						position: position++,
						text: formatCharacterCue(cue.name, cue.extension),
						sceneId: currentSceneId,
						characterId: currentCharacterId,
						metadata: { name: cue.name, extension: cue.extension }
					})
				);
				break;
			}
			case 'dialogue':
				elements.push(
					createDialogue({
						position: position++,
						text,
						sceneId: currentSceneId,
						characterId: currentCharacterId
					})
				);
				break;
			case 'parenthetical':
				elements.push(
					createParenthetical({
						position: position++,
						text: text.replace(/^\(+|\)+$/gu, ''),
						sceneId: currentSceneId,
						characterId: currentCharacterId
					})
				);
				break;
			case 'transition':
				elements.push(
					createTransition({
						position: position++,
						text: text.toUpperCase(),
						sceneId: currentSceneId
					})
				);
				break;
			case 'shot':
				elements.push(
					createShot({
						position: position++,
						text: text.toUpperCase(),
						sceneId: currentSceneId
					})
				);
				break;
			case 'centered':
				elements.push(createCentered({ position: position++, text, sceneId: currentSceneId }));
				break;
			case 'lyrics':
				elements.push(createLyrics({ position: position++, text, sceneId: currentSceneId }));
				break;
			case 'section':
				elements.push(createSection({ position: position++, text, sceneId: currentSceneId }));
				break;
			case 'action':
				elements.push(createAction({ position: position++, text, sceneId: currentSceneId }));
				break;
		}
	}

	const titleField = titleFields.find((field) => field.metadata.field === 'title');
	const authorField = titleFields.find((field) => field.metadata.field === 'author');
	return createScriptDocument({
		id: options.id,
		projectId: options.projectId,
		title: options.title ?? titleField?.text ?? 'Imported Final Draft',
		elements,
		metadata: { author: authorField?.text ?? null }
	});
}

/** Import untrusted FDX text without mutating an existing screenplay on failure. */
export function importFdxDocument(raw: string, options: FdxParseOptions = {}): FdxImportResult {
	if (raw.trim().length === 0) return { ok: false, error: 'The Final Draft file is empty.' };
	let document: ScriptDocument;
	try {
		document = parseFdx(raw, options);
	} catch (error) {
		return {
			ok: false,
			error:
				error instanceof Error
					? `The Final Draft file is invalid: ${error.message}`
					: 'The Final Draft file is invalid.'
		};
	}
	if (document.elements.length === 0) {
		return { ok: false, error: 'No screenplay content was found in the Final Draft file.' };
	}
	const result = scriptDocumentSchema.safeParse(document);
	if (!result.success) {
		return { ok: false, error: 'The imported Final Draft screenplay could not be validated.' };
	}
	return { ok: true, document: result.data };
}
