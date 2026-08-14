/**
 * Every keyboard shortcut in Cadence, in one table.
 *
 * The reason this exists is a bug it would have prevented. Find and Replace was
 * bound by testing `(ctrl || meta) && key === 'f'` without excluding Shift, so
 * `Ctrl+Shift+F` opened Find. Nothing declared that, nothing tested it, and the
 * only way to discover it was to read four files and hold them in your head at
 * once. A shortcut that is written as a condition inside a handler cannot be
 * checked against the other shortcuts; a shortcut that is written as data can.
 *
 * So a chord is declared here, `matches()` decides whether an event is that
 * chord, and the handlers ask. The collision test walks this table and fails the
 * build if two shortcuts in overlapping scopes claim the same chord - which is
 * the check that makes "do not create a shortcut collision" enforceable rather
 * than a request.
 *
 * Element-type bindings are NOT duplicated here. They already live in
 * `screenplay/keyboard.ts`, which the Tiptap extension consumes directly, and
 * copying them would create exactly the second source of truth this file exists
 * to prevent. They are imported and folded in.
 */

import { ELEMENT_SHORTCUTS } from '$lib/screenplay/keyboard';

/**
 * Where a shortcut applies.
 *
 * Two shortcuts may share a chord only if their scopes cannot both be active.
 * `global` overlaps everything; `editor` and `cards` are the two writing
 * surfaces and are mutually exclusive.
 */
export type ShortcutScope = 'global' | 'editor' | 'cards';

export interface Chord {
	/** Ctrl on Windows and Linux, Cmd on macOS. */
	mod?: boolean;
	shift?: boolean;
	alt?: boolean;
	/** The `KeyboardEvent.key` value, compared case-insensitively. */
	key: string;
}

export interface Shortcut {
	id: string;
	label: string;
	scope: ShortcutScope;
	chord: Chord;
	/** Human-readable form. Derived, never written by hand, so it cannot drift. */
	display: string;
	/** Shown in the shortcuts reference. Some bindings are too minor to list. */
	listed?: boolean;
}

const IS_APPLE =
	typeof navigator !== 'undefined' && /Mac|iPhone|iPad/u.test(navigator.platform ?? '');

/** The chord as a writer would read it. */
export function displayChord(chord: Chord): string {
	const parts: string[] = [];
	if (chord.mod) parts.push(IS_APPLE ? 'Cmd' : 'Ctrl');
	if (chord.shift) parts.push('Shift');
	if (chord.alt) parts.push(IS_APPLE ? 'Option' : 'Alt');
	parts.push(chord.key.length === 1 ? chord.key.toUpperCase() : chord.key);
	return parts.join(' + ');
}

/**
 * Whether an event is this chord, exactly.
 *
 * "Exactly" is the whole point. Every modifier is checked, including the ones
 * the chord does not want, so `Ctrl+Shift+F` cannot satisfy a binding that only
 * asked for `Ctrl+F`.
 */
export function matches(event: KeyboardEvent, chord: Chord): boolean {
	const mod = event.ctrlKey || event.metaKey;
	if (Boolean(chord.mod) !== mod) return false;
	if (Boolean(chord.shift) !== event.shiftKey) return false;
	if (Boolean(chord.alt) !== event.altKey) return false;
	return event.key.toLowerCase() === chord.key.toLowerCase();
}

function define(
	id: string,
	label: string,
	scope: ShortcutScope,
	chord: Chord,
	listed = true
): Shortcut {
	return { id, label, scope, chord, display: displayChord(chord), listed };
}

/**
 * The application's own shortcuts.
 *
 * `cycleElementForward` is the writer's override for automatic formatting: when
 * Cadence has guessed the element type and guessed wrong, this is how the writer
 * says so without reaching for a menu. Shift is already spent inside the chord,
 * so the reverse direction stays on Shift+Tab, which has always cycled backwards.
 */
export const APP_SHORTCUTS: readonly Shortcut[] = [
	define('save', 'Save now', 'global', { mod: true, key: 's' }),
	define('find', 'Find & Replace', 'editor', { mod: true, key: 'f' }),
	define('elementMenu', 'Open element menu', 'editor', { mod: true, shift: true, key: 'p' }),
	define('cycleElementForward', 'Change element type', 'editor', {
		mod: true,
		shift: true,
		key: 'f'
	}),
	define('focusMode', 'Focus mode', 'global', { mod: true, shift: true, key: 'Enter' }),
	/*
	 * Mod+Alt+T, alongside Mod+Alt+O for the outline: view toggles share a
	 * shape so the writer learns one pattern rather than three. Mod+Shift+T was
	 * rejected because every browser reopens the last closed tab on it, and a
	 * shortcut the browser eats first is not a shortcut.
	 */
	define('typewriter', 'Typewriter mode', 'global', { mod: true, alt: true, key: 't' }),
	define('outline', 'Show or hide the outline', 'global', { mod: true, alt: true, key: 'o' }),
	/*
	 * The story-graph pair joins the same Mod+Alt family as the outline and
	 * typewriter toggles, because they are the same kind of gesture: show me a
	 * different way of looking at what I am writing. Mod+Alt+I for the contextual
	 * sidecar, Mod+Alt+G for the graph.
	 */
	define('storyContext', 'Show or hide story context', 'global', {
		mod: true,
		alt: true,
		key: 'i'
	}),
	define('storyGraph', 'Open the story graph', 'global', { mod: true, alt: true, key: 'g' }),
	/*
	 * The two ways in by typing. Mod+K and Mod+P are what every editor a writer
	 * has used binds these to, and Jakob's law says the cost of being clever here
	 * is paid by the writer, not by us.
	 */
	define('commandPalette', 'Command palette', 'global', { mod: true, key: 'k' }),
	define('quickOpen', 'Go to scene or character', 'global', { mod: true, key: 'p' }),
	define('shortcuts', 'Keyboard shortcuts', 'global', { mod: true, key: '/' }),
	define('dismiss', 'Dismiss suggestion or dialog', 'global', { key: 'Escape' }, false)
] as const;

export function shortcut(id: string): Shortcut {
	const found = APP_SHORTCUTS.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`No shortcut is registered as "${id}".`);
	return found;
}

/** Two scopes can be active at once when either is global or they are equal. */
export function scopesOverlap(a: ShortcutScope, b: ShortcutScope): boolean {
	return a === b || a === 'global' || b === 'global';
}

export function chordKey(chord: Chord): string {
	return [
		chord.mod ? 'mod' : '',
		chord.shift ? 'shift' : '',
		chord.alt ? 'alt' : '',
		chord.key.toLowerCase()
	]
		.filter(Boolean)
		.join('+');
}

export interface ShortcutCollision {
	chord: string;
	ids: readonly string[];
}

/**
 * Every pair of shortcuts that could fire on the same keystroke.
 *
 * Element bindings are folded in as `editor`-scoped so a new app shortcut cannot
 * quietly shadow `Ctrl+3`. They arrive as Tiptap binding strings ("Mod-3"),
 * which are parsed rather than re-declared.
 */
export function findCollisions(): ShortcutCollision[] {
	const all: Array<{ id: string; scope: ShortcutScope; chord: Chord }> = APP_SHORTCUTS.map(
		(entry) => ({ id: entry.id, scope: entry.scope, chord: entry.chord })
	);

	for (const element of ELEMENT_SHORTCUTS) {
		const parts = element.binding.split('-');
		const key = parts[parts.length - 1];
		all.push({
			id: `element:${element.elementType}`,
			scope: 'editor',
			chord: {
				mod: parts.includes('Mod'),
				shift: parts.includes('Shift'),
				alt: parts.includes('Alt'),
				key
			}
		});
	}

	const collisions: ShortcutCollision[] = [];
	for (let i = 0; i < all.length; i += 1) {
		for (let j = i + 1; j < all.length; j += 1) {
			const a = all[i];
			const b = all[j];
			if (!scopesOverlap(a.scope, b.scope)) continue;
			if (chordKey(a.chord) !== chordKey(b.chord)) continue;
			collisions.push({ chord: chordKey(a.chord), ids: [a.id, b.id] });
		}
	}
	return collisions;
}
