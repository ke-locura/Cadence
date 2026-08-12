import type { ElementType } from './constants';

/**
 * The element type created when the writer presses Enter at the end of a block
 * that already contains text. Encodes standard screenplay flow so writing stays
 * keyboard-driven.
 */
const ENTER_FLOW: Record<ElementType, ElementType> = {
	scene_heading: 'action',
	action: 'action',
	character: 'dialogue',
	parenthetical: 'dialogue',
	dialogue: 'dialogue',
	transition: 'scene_heading',
	shot: 'action',
	// Centred text and lyrics run in runs of their own, so Enter stays put.
	centered: 'centered',
	lyrics: 'lyrics',
	// A section heads what follows; the next thing a writer types is the script.
	section: 'action',
	note: 'action',
	act_break: 'scene_heading',
	page_break: 'action',
	title_page_field: 'action'
};

/** Next block type when Enter is pressed on a non-empty block. */
export function nextElementTypeOnEnter(current: ElementType): ElementType {
	return ENTER_FLOW[current];
}

/**
 * When Enter is pressed on an *empty* block of these types the block itself is
 * converted rather than a new block being inserted. For example, a blank dialogue line
 * returns to action. Returns null when the normal split flow should apply.
 */
export function emptyBlockFallbackType(current: ElementType): ElementType | null {
	void current;
	return null;
}

/** Ordered ring the Tab key cycles through. */
export const TAB_CYCLE: readonly ElementType[] = [
	'scene_heading',
	'action',
	'character',
	'dialogue',
	'parenthetical',
	'transition'
] as const;

/**
 * Cycle the current block to the next (or previous) logical screenplay element
 * type. Tab never inserts a literal tab character into screenplay text.
 */
export function cycleElementType(
	current: ElementType,
	direction: 'forward' | 'backward' = 'forward'
): ElementType {
	const index = TAB_CYCLE.indexOf(current);
	if (index === -1) {
		return direction === 'forward' ? TAB_CYCLE[0] : TAB_CYCLE[TAB_CYCLE.length - 1];
	}
	const delta = direction === 'forward' ? 1 : -1;
	const next = (index + delta + TAB_CYCLE.length) % TAB_CYCLE.length;
	return TAB_CYCLE[next];
}

export interface ElementShortcut {
	elementType: ElementType;
	label: string;
	/** Tiptap keyboard binding, using "Mod" for Ctrl/Cmd. */
	binding: string;
	/** Human-readable form shown in the shortcuts menu. */
	display: string;
}

/**
 * Keyboard shortcuts for switching the active block type. These are kept in a
 * single table so the editor, tooltips, and shortcuts reference cannot drift.
 */
export const ELEMENT_SHORTCUTS: readonly ElementShortcut[] = [
	{
		elementType: 'scene_heading',
		label: 'Location',
		binding: 'Mod-1',
		display: 'Ctrl/Cmd + 1'
	},
	{ elementType: 'action', label: 'Action', binding: 'Mod-2', display: 'Ctrl/Cmd + 2' },
	{
		elementType: 'character',
		label: 'Character',
		binding: 'Mod-3',
		display: 'Ctrl/Cmd + 3'
	},
	{ elementType: 'dialogue', label: 'Dialogue', binding: 'Mod-4', display: 'Ctrl/Cmd + 4' },
	{
		elementType: 'parenthetical',
		label: 'Parenthetical',
		binding: 'Mod-5',
		display: 'Ctrl/Cmd + 5'
	},
	{
		elementType: 'transition',
		label: 'Transition',
		binding: 'Mod-6',
		display: 'Ctrl/Cmd + 6'
	}
] as const;

export interface EditorShortcut {
	label: string;
	display: string;
}

/** Non-element editor shortcuts surfaced in the shortcuts reference. */
export const EDITOR_SHORTCUTS: readonly EditorShortcut[] = [
	{ label: 'Undo', display: 'Ctrl/Cmd + Z' },
	{ label: 'Redo', display: 'Ctrl/Cmd + Shift + Z' },
	{ label: 'Find & Replace', display: 'Ctrl/Cmd + F' },
	{ label: 'Open element menu', display: 'Ctrl/Cmd + Shift + P' },
	{ label: 'Element choices', display: 'Tab / Shift + Tab' },
	{ label: 'New block / smart flow', display: 'Enter' },
	{ label: 'Soft line break', display: 'Shift + Enter' },
	{ label: 'Accept suggestion', display: 'Enter or Tab' },
	{ label: 'Dismiss suggestion / dialog', display: 'Escape' }
] as const;
