import type { ElementType } from './constants';
import { nextElementTypeOnEnter } from './keyboard';

export interface ScreenplayElementCommand {
	type: Extract<
		ElementType,
		| 'scene_heading'
		| 'action'
		| 'character'
		| 'dialogue'
		| 'parenthetical'
		| 'transition'
		| 'centered'
		| 'lyrics'
		| 'section'
	>;
	label: string;
	toolbarLabel: string;
	shortcut: string;
}

export const SCREENPLAY_ELEMENT_COMMANDS: readonly ScreenplayElementCommand[] = [
	{ type: 'action', label: 'Continue Scene', toolbarLabel: 'Action', shortcut: 'Ctrl/Cmd + 2' },
	{ type: 'character', label: 'Character', toolbarLabel: 'Character', shortcut: 'Ctrl/Cmd + 3' },
	{ type: 'dialogue', label: 'Dialogue', toolbarLabel: 'Dialogue', shortcut: 'Ctrl/Cmd + 4' },
	{ type: 'scene_heading', label: 'Location', toolbarLabel: 'Location', shortcut: 'Ctrl/Cmd + 1' },
	{
		type: 'parenthetical',
		label: 'Parenthetical',
		toolbarLabel: 'Parenthetical',
		shortcut: 'Ctrl/Cmd + 5'
	},
	{ type: 'transition', label: 'Transition', toolbarLabel: 'Transition', shortcut: 'Ctrl/Cmd + 6' },
	/*
	 * The three structural elements, reachable from the element menu and the
	 * command palette but deliberately absent from the toolbar below.
	 *
	 * A writer reaches for action, dialogue and a slugline constantly and for a
	 * section a few times a script, so putting all nine in one row would cost the
	 * common six their prominence to make the rare three marginally quicker.
	 */
	{ type: 'centered', label: 'Centered', toolbarLabel: 'Centered', shortcut: '' },
	{ type: 'lyrics', label: 'Lyrics', toolbarLabel: 'Lyrics', shortcut: '' },
	{ type: 'section', label: 'Section', toolbarLabel: 'Section', shortcut: '' }
] as const;

export const TOOLBAR_ELEMENT_COMMANDS: readonly ScreenplayElementCommand[] = [
	SCREENPLAY_ELEMENT_COMMANDS[3],
	SCREENPLAY_ELEMENT_COMMANDS[0],
	SCREENPLAY_ELEMENT_COMMANDS[1],
	SCREENPLAY_ELEMENT_COMMANDS[2],
	SCREENPLAY_ELEMENT_COMMANDS[4],
	SCREENPLAY_ELEMENT_COMMANDS[5]
] as const;

export type EnterResolution =
	| { kind: 'insert'; type: ElementType; openElements: boolean }
	| { kind: 'open-elements'; initialType: ScreenplayElementCommand['type'] }
	| { kind: 'open-characters' };

/** Pure screenplay Enter state machine, shared by UI behavior and regression tests. */
export function resolveEnterAction(type: ElementType, isEmpty: boolean): EnterResolution {
	if (isEmpty) {
		if (type === 'character') return { kind: 'open-characters' };
		return {
			kind: 'open-elements',
			initialType: type === 'dialogue' ? 'character' : commandType(type)
		};
	}
	return {
		kind: 'insert',
		type: nextElementTypeOnEnter(type),
		openElements: type === 'action'
	};
}

function commandType(type: ElementType): ScreenplayElementCommand['type'] {
	return SCREENPLAY_ELEMENT_COMMANDS.some((command) => command.type === type)
		? (type as ScreenplayElementCommand['type'])
		: 'action';
}

function normalise(value: string): string {
	return value.trim().toLocaleLowerCase().replace(/\s+/gu, ' ');
}

/** Filter without mutating command order; matches labels, toolbar aliases, and types. */
export function filterElementCommands(query: string): ScreenplayElementCommand[] {
	const needle = normalise(query);
	if (!needle) return [...SCREENPLAY_ELEMENT_COMMANDS];
	return SCREENPLAY_ELEMENT_COMMANDS.filter((command) =>
		[command.label, command.toolbarLabel, command.type.replace('_', ' ')].some((candidate) =>
			normalise(candidate).includes(needle)
		)
	);
}

export function elementLabel(type: ElementType): string {
	return (
		TOOLBAR_ELEMENT_COMMANDS.find((command) => command.type === type)?.toolbarLabel ??
		type.replaceAll('_', ' ')
	);
}
