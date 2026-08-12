import { describe, expect, it } from 'vitest';
import {
	APP_SHORTCUTS,
	chordKey,
	displayChord,
	findCollisions,
	matches,
	scopesOverlap,
	shortcut
} from './registry';

function press(key: string, modifiers: Partial<KeyboardEvent> = {}): KeyboardEvent {
	return {
		key,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		...modifiers
	} as KeyboardEvent;
}

describe('the registry is the single source of truth', () => {
	/** The check that makes "do not create a shortcut collision" enforceable. */
	it('has no two shortcuts claiming the same chord in overlapping scopes', () => {
		expect(findCollisions()).toEqual([]);
	});

	it('gives every shortcut a unique id', () => {
		const ids = APP_SHORTCUTS.map((entry) => entry.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('throws rather than returning undefined for an unregistered id', () => {
		expect(() => shortcut('does-not-exist')).toThrow();
	});

	it('derives the display string instead of letting it be written by hand', () => {
		expect(shortcut('elementMenu').display).toBe(displayChord(shortcut('elementMenu').chord));
	});
});

describe('matching is exact', () => {
	/**
	 * The bug this registry was written for. Find was bound as
	 * `(ctrl||meta) && key === 'f'`, so Ctrl+Shift+F opened Find and there was
	 * nowhere to put a separate Ctrl+Shift+F binding.
	 */
	it('does not let Ctrl+Shift+F satisfy the Ctrl+F binding', () => {
		const find = shortcut('find').chord;
		expect(matches(press('f', { ctrlKey: true }), find)).toBe(true);
		expect(matches(press('f', { ctrlKey: true, shiftKey: true }), find)).toBe(false);
	});

	it('matches Ctrl+Shift+F only for element cycling', () => {
		const cycle = shortcut('cycleElementForward').chord;
		expect(matches(press('f', { ctrlKey: true, shiftKey: true }), cycle)).toBe(true);
		expect(matches(press('f', { ctrlKey: true }), cycle)).toBe(false);
	});

	it('treats Cmd as Mod, so a Mac writer gets the same bindings', () => {
		expect(matches(press('s', { metaKey: true }), shortcut('save').chord)).toBe(true);
	});

	it('rejects a chord that carries a modifier the binding did not ask for', () => {
		expect(matches(press('s', { ctrlKey: true, altKey: true }), shortcut('save').chord)).toBe(
			false
		);
	});

	it('is case-insensitive on the key', () => {
		expect(matches(press('F', { ctrlKey: true }), shortcut('find').chord)).toBe(true);
	});

	it('matches a bare key with no modifiers', () => {
		expect(matches(press('Escape'), shortcut('dismiss').chord)).toBe(true);
		expect(matches(press('Escape', { ctrlKey: true }), shortcut('dismiss').chord)).toBe(false);
	});
});

describe('scopes', () => {
	it('lets two surfaces that are never both active share a chord', () => {
		expect(scopesOverlap('editor', 'cards')).toBe(false);
	});

	it('treats global as overlapping everything', () => {
		expect(scopesOverlap('global', 'editor')).toBe(true);
		expect(scopesOverlap('cards', 'global')).toBe(true);
	});
});

describe('chord identity', () => {
	it('is order-independent and case-insensitive', () => {
		expect(chordKey({ mod: true, shift: true, key: 'F' })).toBe(
			chordKey({ shift: true, mod: true, key: 'f' })
		);
	});

	it('distinguishes chords that differ only by a modifier', () => {
		expect(chordKey({ mod: true, key: 'f' })).not.toBe(
			chordKey({ mod: true, shift: true, key: 'f' })
		);
	});
});

describe('the shortcuts the brief specifies', () => {
	it('reserves Ctrl+Shift+F for element cycling and not for focus mode', () => {
		const cycling = shortcut('cycleElementForward');
		expect(chordKey(cycling.chord)).toBe('mod+shift+f');
		expect(chordKey(shortcut('focusMode').chord)).not.toBe('mod+shift+f');
	});

	it('gives focus mode a chord of its own', () => {
		expect(shortcut('focusMode').chord.key).toBe('Enter');
	});
});
