import { Extension, Node, mergeAttributes, type JSONContent } from '@tiptap/core';
import { history, redo, undo } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import { parseCharacterCue, formatCharacterCue } from './characters';
import { relinkScenes, reindexPositions } from './commands';
import { ELEMENT_TYPES, type ElementType } from './constants';
import { createElementOfType } from './factories';
import { cycleElementType, nextElementTypeOnEnter, ELEMENT_SHORTCUTS } from './keyboard';
import { parseSceneHeading } from './scene-heading';
import type {
	ActBreakElement,
	CharacterElement,
	DialogueElement,
	NoteElement,
	PageBreakElement,
	SceneHeadingElement,
	ScreenplayElement,
	ScriptDocument,
	TitlePageFieldElement
} from './types';

const ELEMENT_TYPE_SET = new Set<string>(ELEMENT_TYPES);

function generateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function coerceType(value: unknown): ElementType {
	return typeof value === 'string' && ELEMENT_TYPE_SET.has(value)
		? (value as ElementType)
		: 'action';
}

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		screenplay: {
			setScreenplayBlockType: (type: ElementType) => ReturnType;
			applyScreenplayElement: (type: ElementType) => ReturnType;
			splitScreenplayBlock: (type: ElementType) => ReturnType;
			cycleScreenplayBlockType: (direction: 'forward' | 'backward') => ReturnType;
		};
		screenplayHistory: {
			undoScreenplay: () => ReturnType;
			redoScreenplay: () => ReturnType;
		};
	}
}

/** Top-level document holding a non-empty run of screenplay blocks. */
export const ScreenplayDocument = Node.create({
	name: 'doc',
	topNode: true,
	content: 'screenplayBlock+'
});

/** Inline text node. */
export const ScreenplayText = Node.create({
	name: 'text',
	group: 'inline'
});

/** A deliberate soft line break inside a screenplay block. */
export const ScreenplayHardBreak = Node.create({
	name: 'hardBreak',
	inline: true,
	group: 'inline',
	selectable: false,
	atom: true,

	parseHTML() {
		return [{ tag: 'br' }];
	},

	renderHTML() {
		return ['br'];
	}
});

/** A single screenplay element rendered as a typed block. */
export const ScreenplayBlock = Node.create({
	name: 'screenplayBlock',
	group: 'block',
	content: 'inline*',
	defining: true,

	addAttributes() {
		return {
			elementType: {
				default: 'action',
				parseHTML: (element) => element.getAttribute('data-element-type') ?? 'action',
				renderHTML: (attributes) => ({ 'data-element-type': attributes.elementType })
			},
			elementId: {
				default: null,
				parseHTML: (element) => element.getAttribute('data-element-id'),
				renderHTML: (attributes) =>
					attributes.elementId ? { 'data-element-id': attributes.elementId } : {}
			}
		};
	},

	parseHTML() {
		return [{ tag: 'div[data-element-type]' }];
	},

	renderHTML({ HTMLAttributes, node }) {
		const type = coerceType(node.attrs.elementType);
		return ['div', mergeAttributes(HTMLAttributes, { class: `sp-block sp-${type}` }), 0];
	},

	addCommands() {
		return {
			setScreenplayBlockType:
				(type: ElementType) =>
				({ commands }) =>
					commands.updateAttributes('screenplayBlock', { elementType: type }),
			applyScreenplayElement:
				(type: ElementType) =>
				({ state, dispatch }) => {
					const { $from } = state.selection;
					if ($from.parent.type.name !== 'screenplayBlock') return false;
					const isEmpty = $from.parent.content.size === 0;
					if (!dispatch) return true;

					const tr = state.tr;
					const seedParenthetical = type === 'parenthetical';
					if (isEmpty) {
						const blockPos = $from.before();
						tr.setNodeAttribute(blockPos, 'elementType', type);
						if (seedParenthetical) {
							const contentStart = tr.doc.resolve(blockPos + 1).pos;
							tr.insertText('()', contentStart);
							tr.setSelection(TextSelection.create(tr.doc, contentStart + 1));
						}
					} else {
						const insertPos = $from.after();
						const content = seedParenthetical ? state.schema.text('()') : undefined;
						const block = state.schema.nodes.screenplayBlock.create(
							{ elementType: type, elementId: generateId() },
							content
						);
						tr.insert(insertPos, block);
						tr.setSelection(TextSelection.create(tr.doc, insertPos + (seedParenthetical ? 2 : 1)));
					}

					dispatch(tr.scrollIntoView());
					return true;
				},
			splitScreenplayBlock:
				(type: ElementType) =>
				({ state, dispatch, chain }) => {
					const { $from } = state.selection;
					const currentType = coerceType($from.parent.attrs.elementType);
					const isBeforeSeededParentheticalClose =
						currentType === 'parenthetical' &&
						$from.parent.textContent.endsWith(')') &&
						$from.parentOffset === $from.parent.content.size - 1;

					// Parentheticals are edited inside seeded delimiters. Enter from the natural
					// caret position must keep the closing delimiter with the parenthetical.
					if (isBeforeSeededParentheticalClose) {
						if (!dispatch) return true;
						const insertPos = $from.after();
						const block = state.schema.nodes.screenplayBlock.create({
							elementType: type,
							elementId: generateId()
						});
						const tr = state.tr.insert(insertPos, block);
						tr.setSelection(TextSelection.create(tr.doc, insertPos + 1));
						dispatch(tr.scrollIntoView());
						return true;
					}

					return chain()
						.splitBlock()
						.command(({ tr, dispatch: chainedDispatch }) => {
							if (chainedDispatch) {
								const pos = tr.selection.$from.before();
								tr.setNodeAttribute(pos, 'elementType', type);
								tr.setNodeAttribute(pos, 'elementId', generateId());
							}
							return true;
						})
						.run();
				},
			cycleScreenplayBlockType:
				(direction: 'forward' | 'backward') =>
				({ state, commands }) => {
					const current = coerceType(state.selection.$from.parent.attrs.elementType);
					return commands.updateAttributes('screenplayBlock', {
						elementType: cycleElementType(current, direction)
					});
				}
		};
	},

	addKeyboardShortcuts() {
		const elementBindings: Record<string, () => boolean> = {};
		for (const shortcut of ELEMENT_SHORTCUTS) {
			elementBindings[shortcut.binding] = () =>
				this.editor.commands.setScreenplayBlockType(shortcut.elementType);
		}

		return {
			...elementBindings,
			Enter: () => {
				const { state } = this.editor;
				const parent = state.selection.$from.parent;
				const type = coerceType(parent.attrs.elementType);
				const isEmpty = parent.content.size === 0;
				if (isEmpty) return true;
				const next = nextElementTypeOnEnter(type);
				return this.editor.commands.splitScreenplayBlock(next);
			},
			Tab: () => this.editor.commands.cycleScreenplayBlockType('forward'),
			'Shift-Tab': () => this.editor.commands.cycleScreenplayBlockType('backward')
		};
	}
});

/** Undo/redo backed by the ProseMirror history plugin. */
export const ScreenplayHistory = Extension.create({
	name: 'screenplayHistory',

	addProseMirrorPlugins() {
		return [history()];
	},

	addCommands() {
		return {
			undoScreenplay:
				() =>
				({ state, dispatch }) =>
					undo(state, dispatch),
			redoScreenplay:
				() =>
				({ state, dispatch }) =>
					redo(state, dispatch)
		};
	},

	addKeyboardShortcuts() {
		return {
			'Mod-z': () => this.editor.commands.undoScreenplay(),
			'Mod-y': () => this.editor.commands.redoScreenplay(),
			'Shift-Mod-z': () => this.editor.commands.redoScreenplay()
		};
	}
});

export const screenplayExtensions = [
	ScreenplayDocument,
	ScreenplayText,
	ScreenplayHardBreak,
	ScreenplayBlock,
	ScreenplayHistory
];

function emptyActionBlock(): JSONContent {
	return {
		type: 'screenplayBlock',
		attrs: { elementType: 'action', elementId: generateId() },
		content: []
	};
}

/** Convert screenplay elements into a ProseMirror document JSON value. */
export function elementsToProseMirror(elements: readonly ScreenplayElement[]): JSONContent {
	const blocks: JSONContent[] = [...elements]
		.sort((a, b) => a.position - b.position)
		.map((element) => {
			const sourceText =
				element.type === 'parenthetical' && element.text.length > 0
					? `(${element.text.replace(/^\s*\(|\)\s*$/gu, '').trim()})`
					: element.text;
			const content: JSONContent[] = [];
			sourceText.split('\n').forEach((line, index) => {
				if (index > 0) content.push({ type: 'hardBreak' });
				if (line.length > 0) content.push({ type: 'text', text: line });
			});
			return {
				type: 'screenplayBlock',
				attrs: { elementType: element.type, elementId: element.id },
				content
			};
		});

	return { type: 'doc', content: blocks.length > 0 ? blocks : [emptyActionBlock()] };
}

/** Convert the canonical document into a ProseMirror document JSON value. */
export function documentToProseMirror(document: ScriptDocument): JSONContent {
	return elementsToProseMirror(document.elements);
}

function blockText(block: JSONContent): string {
	return (block.content ?? [])
		.map((node) => (node.type === 'hardBreak' ? '\n' : (node.text ?? '')))
		.join('');
}

function buildTypedElement(
	type: ElementType,
	id: string,
	text: string,
	previous: ScreenplayElement | undefined
): ScreenplayElement {
	const sameType = previous?.type === type;
	const base = {
		id,
		text,
		position: sameType ? previous?.position : undefined,
		createdAt: previous?.createdAt,
		updatedAt: previous?.updatedAt,
		revision: previous?.revision,
		formatting: previous?.formatting,
		hidden: previous?.hidden,
		archived: previous?.archived,
		sceneId: sameType ? (previous?.sceneId ?? null) : null,
		characterId: sameType ? (previous?.characterId ?? null) : null
	};

	if (type === 'scene_heading') {
		const parsed = parseSceneHeading(text);
		const prevMeta = previous?.type === 'scene_heading' ? previous.metadata : null;
		const normalizedText = text.toUpperCase();
		const element = createElementOfType('scene_heading', {
			...base,
			text: normalizedText
		}) as SceneHeadingElement;
		return {
			...element,
			metadata:
				previous?.type === 'scene_heading' && previous.text === normalizedText
					? { ...previous.metadata }
					: {
							interiorExterior: parsed.interiorExterior,
							location: parsed.location,
							timeOfDay: parsed.timeOfDay,
							sceneNumber: prevMeta?.sceneNumber ?? null,
							sceneNumberLocked: prevMeta?.sceneNumberLocked ?? false,
							summary: prevMeta?.summary ?? null,
							keyTakeaways: prevMeta?.keyTakeaways ?? [],
							cardNotes: prevMeta?.cardNotes ?? null,
							plannedCharacters: prevMeta?.plannedCharacters ?? [],
							status: prevMeta?.status ?? 'draft',
							cardStatus: prevMeta?.cardStatus ?? 'idea'
						}
		};
	}

	if (type === 'character') {
		const parsed = parseCharacterCue(text);
		const normalizedText = text.length > 0 ? formatCharacterCue(parsed.name, parsed.extension) : '';
		const fallbackName = previous?.type === 'character' ? previous.metadata.name : 'CHARACTER';
		const element = createElementOfType('character', {
			...base,
			text: normalizedText
		}) as CharacterElement;
		return {
			...element,
			metadata:
				previous?.type === 'character' && previous.text === normalizedText
					? { ...previous.metadata }
					: { name: parsed.name || fallbackName, extension: parsed.extension }
		};
	}

	if (type === 'transition' || type === 'shot') {
		return createElementOfType(type, { ...base, text: text.toUpperCase() });
	}

	if (type === 'parenthetical') {
		return createElementOfType(type, {
			...base,
			text: text.replace(/^\s*\(|\)\s*$/gu, '').trim()
		});
	}

	if (type === 'dialogue') {
		const element = createElementOfType(type, base) as DialogueElement;
		return previous?.type === 'dialogue'
			? { ...element, metadata: { ...previous.metadata } }
			: element;
	}

	if (type === 'note') {
		const element = createElementOfType(type, base) as NoteElement;
		return previous?.type === 'note' ? { ...element, metadata: { ...previous.metadata } } : element;
	}

	if (type === 'act_break') {
		const element = createElementOfType(type, base) as ActBreakElement;
		return previous?.type === 'act_break'
			? { ...element, metadata: { ...previous.metadata } }
			: element;
	}

	if (type === 'page_break') {
		const element = createElementOfType(type, base) as PageBreakElement;
		return previous?.type === 'page_break'
			? { ...element, metadata: { ...previous.metadata } }
			: element;
	}

	if (type === 'title_page_field') {
		const element = createElementOfType(type, base) as TitlePageFieldElement;
		return previous?.type === 'title_page_field'
			? { ...element, metadata: { ...previous.metadata } }
			: element;
	}

	return createElementOfType(type, base);
}

/**
 * Convert a ProseMirror projection back to elements without assuming that the
 * projection contains the whole screenplay. Existing scene and character
 * links are retained; callers editing a scene/segment should splice this result
 * into the full array and then call `normalizeScreenplayEditorElements`.
 */
export function proseMirrorToElements(
	pmDoc: JSONContent,
	previousElements: readonly ScreenplayElement[]
): ScreenplayElement[] {
	const previousById = new Map(previousElements.map((element) => [element.id, element]));
	const rawElements: ScreenplayElement[] = (pmDoc.content ?? []).map((block) => {
		const type = coerceType(block.attrs?.elementType);
		const id = typeof block.attrs?.elementId === 'string' ? block.attrs.elementId : generateId();
		return buildTypedElement(type, id, blockText(block), previousById.get(id));
	});
	return reindexPositions(rawElements);
}

/** Normalize links after editor elements have been merged into the full document. */
export function normalizeScreenplayEditorElements(
	elements: readonly ScreenplayElement[]
): ScreenplayElement[] {
	return reindexPositions(relinkScenes(relinkCharacters(elements)));
}

/**
 * Rebuild the canonical document from a ProseMirror document JSON value.
 * Element identity, timestamps and per-type metadata are preserved where the
 * block already existed; new blocks are created via the domain factories.
 * Scenes and characters are relinked so downstream derivations stay correct.
 */
export function proseMirrorToDocument(pmDoc: JSONContent, base: ScriptDocument): ScriptDocument {
	const normalized = normalizeScreenplayEditorElements(proseMirrorToElements(pmDoc, base.elements));

	return {
		...base,
		elements: normalized,
		revision: base.revision + 1,
		updatedAt: new Date().toISOString()
	};
}

/** Link dialogue and parentheticals to the nearest preceding character cue. */
function relinkCharacters(elements: readonly ScreenplayElement[]): ScreenplayElement[] {
	let currentCharacterId: string | null = null;
	return elements.map((element) => {
		if (element.type === 'character') {
			currentCharacterId = element.characterId ?? element.id;
			return element.characterId === currentCharacterId
				? element
				: { ...element, characterId: currentCharacterId };
		}
		if (element.type === 'dialogue') {
			return element.characterId === currentCharacterId
				? element
				: { ...element, characterId: currentCharacterId };
		}
		if (element.type === 'parenthetical') {
			const id = currentCharacterId ?? element.characterId;
			return element.characterId === id ? element : { ...element, characterId: id };
		}
		return element;
	});
}
