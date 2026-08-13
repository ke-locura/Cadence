<script lang="ts">
	import { onMount } from 'svelte';
	import { Editor } from '@tiptap/core';
	import {
		collectCharacterNames,
		cycleElementType,
		detectElementType,
		documentToProseMirror,
		elementsToProseMirror,
		elementLabel,
		filterElementCommands,
		getSuggestions,
		resolveEnterAction,
		screenplayExtensions,
		shouldAutoApply,
		ELEMENT_TYPES,
		type Detection,
		type ElementType,
		type ScreenplayElementCommand,
		type SuggestionItem,
		type SuggestionKind
	} from '$lib/screenplay';
	import ElementIndicator from './ElementIndicator.svelte';
	import AnnotationLayer from './AnnotationLayer.svelte';
	import { matches, shortcut } from '$lib/shortcuts/registry';
	import { applyTypewriterScroll } from '$lib/editor/typewriter';
	import type { EditorScope, EditorSession } from '$lib/stores/editor-store.svelte';
	import CharacterSuggestionMenu from './CharacterSuggestionMenu.svelte';
	import SceneHeadingSuggestionMenu from './SceneHeadingSuggestionMenu.svelte';
	import TransitionSuggestionMenu from './TransitionSuggestionMenu.svelte';
	import ElementCommandMenu from './ElementCommandMenu.svelte';

	interface Props {
		session: EditorSession;
		scope?: EditorScope;
		ariaLabel?: string;
		restoreElementId?: string | null;
		restoreOffset?: number;
		/** Keep the writing line at eye level as the writer types. */
		typewriter?: boolean;
	}

	let {
		session,
		scope = { kind: 'document' },
		ariaLabel = 'Screenplay editor',
		restoreElementId = null,
		restoreOffset = 0,
		typewriter = false
	}: Props = $props();

	function editorContent() {
		return scope.kind === 'document'
			? documentToProseMirror(session.document)
			: elementsToProseMirror(session.getEditorScopeElements(scope));
	}

	function scopedElementType(type: ElementType): ElementType {
		return scope.kind === 'scene' && type === 'scene_heading' ? 'action' : type;
	}

	function scopedElementCommands(query: string): ScreenplayElementCommand[] {
		const commands = filterElementCommands(query);
		return scope.kind === 'scene'
			? commands.filter((command) => command.type !== 'scene_heading')
			: commands;
	}

	const ELEMENT_TYPE_SET = new Set<string>(ELEMENT_TYPES);
	function coerceType(value: unknown): ElementType {
		return typeof value === 'string' && ELEMENT_TYPE_SET.has(value)
			? (value as ElementType)
			: 'action';
	}

	let host = $state<HTMLDivElement>();
	let editor: Editor | null = null;
	let appliedReloadToken = 0;
	let restoringSelection = true;

	/**
	 * What Cadence thinks the current line is.
	 *
	 * Advisory. It drives the margin indicator, and it is allowed to reformat the
	 * line only at the moment the writer leaves it, and only when the reading is
	 * unambiguous. Nothing here reformats mid-word.
	 */
	let detection = $state<Detection | null>(null);

	/**
	 * Character names, refreshed on a timer rather than per keystroke.
	 *
	 * `session.document` is a new object after every edit, so caching on its
	 * identity would never hit. Collecting names is a walk of the whole
	 * screenplay, which is exactly the kind of work that must not happen between
	 * two keypresses on a 150-page script.
	 *
	 * Being briefly stale is harmless: the list only ever *raises* confidence that
	 * a line in capitals is a character cue, so a name typed half a second ago is
	 * treated as unknown until the next refresh. That errs towards leaving the
	 * writer's text alone, which is the direction this whole feature errs in.
	 */
	let knownCharacters: readonly string[] = [];
	let namesTimer: ReturnType<typeof setTimeout> | null = null;
	const NAME_REFRESH_MS = 400;

	/** What the writer has selected, for the annotation actions. */
	let passage = $state<{ elementId: string; sceneId: string | null; text: string } | null>(null);
	/** Bumped whenever the document changes, so markers re-measure. */
	let layoutRevision = $state(0);

	/** The heading currently washed by an arrival from the outline. */
	let flashedNode: HTMLElement | null = null;
	let flashTimer: ReturnType<typeof setTimeout> | null = null;

	/**
	 * Keep the writing line at eye level.
	 *
	 * Reads the caret's position from the view and asks the pure arithmetic in
	 * `typewriter.ts` whether the page should move; that function returns null far
	 * more often than a number, which is what stops this running on every
	 * keystroke.
	 *
	 * `coordsAtPos` is a measurement of one position, not of the document, so the
	 * cost does not grow with the length of the screenplay. Nothing here writes to
	 * reactive state, so a scroll cannot feed back into another scroll.
	 */
	function keepCaretAtEyeLevel(): void {
		if (!editor || !typewriter) return;
		const scroller = host?.closest<HTMLElement>('[data-editor-scroll]') ?? null;
		if (!scroller) return;

		const head = editor.state.selection.head;
		let caret: { top: number; bottom: number };
		try {
			caret = editor.view.coordsAtPos(head);
		} catch {
			// The position can be momentarily unresolvable mid-transaction. Doing
			// nothing is correct; the next selection update will ask again.
			return;
		}

		applyTypewriterScroll(scroller, caret);
	}

	function scheduleNameRefresh(): void {
		if (namesTimer !== null) return;
		namesTimer = setTimeout(() => {
			namesTimer = null;
			knownCharacters = collectCharacterNames(session.document.elements);
		}, NAME_REFRESH_MS);
	}

	interface MenuPosition {
		x: number;
		y: number;
		above: boolean;
		maxHeight: number;
	}

	interface SuggestionMenuState extends MenuPosition {
		open: boolean;
		kind: SuggestionKind;
		title: string;
		items: SuggestionItem[];
		activeIndex: number;
	}

	interface CommandMenuState extends MenuPosition {
		open: boolean;
		query: string;
		items: ScreenplayElementCommand[];
		activeIndex: number;
		blockIndex: number;
	}

	let menu = $state<SuggestionMenuState>({
		open: false,
		kind: 'none',
		title: '',
		items: [],
		activeIndex: 0,
		x: 0,
		y: 0,
		above: false,
		maxHeight: 240
	});
	let commandMenu = $state<CommandMenuState>({
		open: false,
		query: '',
		items: scopedElementCommands(''),
		activeIndex: 0,
		blockIndex: 0,
		x: 0,
		y: 0,
		above: false,
		maxHeight: 330
	});
	let lastQuery = '';
	let dismissedSuggestionKey = '';

	function titleFor(kind: SuggestionKind): string {
		switch (kind) {
			case 'scene-prefix':
				return 'Location type';
			case 'scene-location':
				return 'Project locations';
			case 'scene-time':
				return 'Time of day';
			case 'transition':
				return 'Transitions';
			default:
				return 'Project characters';
		}
	}

	function closeSuggestions(): void {
		if (menu.open) menu = { ...menu, open: false };
	}

	function closeCommandMenu(): void {
		if (commandMenu.open) commandMenu = { ...commandMenu, open: false, query: '' };
	}

	function closeMenus(): void {
		closeSuggestions();
		closeCommandMenu();
	}

	function currentBlockText(): string {
		return editor?.state.selection.$from.parent.textContent ?? '';
	}

	function currentElementId(): string | null {
		const value = editor?.state.selection.$from.parent.attrs.elementId;
		return typeof value === 'string' ? value : null;
	}

	function menuPosition(desiredHeight: number, desiredWidth: number): MenuPosition | null {
		if (!editor) return null;
		let coords: { left: number; top: number; bottom: number };
		try {
			coords = editor.view.coordsAtPos(editor.state.selection.from);
		} catch {
			return null;
		}
		const edge = 8;
		const gap = 4;
		const belowSpace = Math.max(0, window.innerHeight - coords.bottom - gap - edge);
		const aboveSpace = Math.max(0, coords.top - gap - edge);
		const above = belowSpace < Math.min(desiredHeight, 200) && aboveSpace > belowSpace;
		const availableHeight = above ? aboveSpace : belowSpace;
		return {
			x: Math.max(edge, Math.min(coords.left, window.innerWidth - desiredWidth - edge)),
			y: above ? coords.top - gap : coords.bottom + gap,
			above,
			maxHeight: Math.max(40, Math.min(desiredHeight, availableHeight))
		};
	}

	function repositionMenus(): void {
		if (menu.open) {
			const position = menuPosition(240, 320);
			if (position) menu = { ...menu, ...position };
		}
		if (commandMenu.open) {
			const position = menuPosition(330, 300);
			if (position) commandMenu = { ...commandMenu, ...position };
		}
	}

	function updateSuggestions(
		type: ElementType,
		text: string,
		selectionSize: number,
		forceCharacterMenu = false
	): void {
		if (!editor || !editor.isFocused || selectionSize > 0 || commandMenu.open) {
			closeSuggestions();
			return;
		}
		const elementId = currentElementId();
		const key = `${elementId ?? ''}:${type}:${text}`;
		if (key === dismissedSuggestionKey) {
			closeSuggestions();
			return;
		}
		const result = getSuggestions(session.document, type, text, { activeElementId: elementId });
		if (result.items.length === 0 && !(forceCharacterMenu && type === 'character')) {
			closeSuggestions();
			return;
		}
		const position = menuPosition(240, 320);
		if (!position) {
			closeSuggestions();
			return;
		}
		const activeIndex =
			result.query === lastQuery
				? Math.min(menu.activeIndex, Math.max(0, result.items.length - 1))
				: 0;
		lastQuery = result.query;
		menu = {
			open: true,
			kind: result.kind === 'none' ? 'character' : result.kind,
			title: titleFor(result.kind === 'none' ? 'character' : result.kind),
			items: result.items,
			activeIndex,
			...position
		};
	}

	function openElementMenu(initialType: ScreenplayElementCommand['type'] = 'action'): void {
		if (!editor) return;
		closeSuggestions();
		const items = scopedElementCommands('');
		const scopedInitialType = scopedElementType(initialType);
		const activeIndex = Math.max(
			0,
			items.findIndex((item) => item.type === scopedInitialType)
		);
		const position = menuPosition(330, 300);
		if (!position) return;
		commandMenu = {
			open: true,
			query: '',
			items,
			activeIndex,
			blockIndex: editor.state.selection.$from.index(0),
			...position
		};
	}

	function filterCommandMenu(query: string): void {
		const items = scopedElementCommands(query);
		commandMenu = { ...commandMenu, query, items, activeIndex: 0 };
	}

	function syncSelection(): void {
		if (!editor || restoringSelection) return;
		const { state } = editor;
		const sel = state.selection;
		const parent = sel.$from.parent;
		const elementType = coerceType(parent.attrs.elementType);
		const elementId = typeof parent.attrs.elementId === 'string' ? parent.attrs.elementId : null;
		const element = elementId
			? session.document.elements.find((candidate) => candidate.id === elementId)
			: undefined;
		const blockIndex = sel.$from.index(0);
		if (commandMenu.open && commandMenu.blockIndex !== blockIndex) closeCommandMenu();
		session.onSelectionUpdate({
			elementType,
			elementId,
			blockIndex,
			blockCount: state.doc.childCount,
			selectionSize: Math.abs(sel.to - sel.from),
			sceneId: element?.sceneId ?? null,
			cursorOffset: sel.$from.parentOffset
		});
		const textThroughCaret = parent.textBetween(0, sel.$from.parentOffset, '\n', '\n');
		updateSuggestions(elementType, textThroughCaret, Math.abs(sel.to - sel.from));

		/*
		 * Detection reads one line and one neighbour, never the document. The
		 * previous block comes straight off the ProseMirror node at blockIndex - 1,
		 * so the cost per keystroke is the length of the current line and nothing
		 * more; the only whole-screenplay work, collecting character names, is on
		 * the timer above.
		 */
		const previous = blockIndex > 0 ? state.doc.child(blockIndex - 1) : null;
		detection = detectElementType(parent.textContent, {
			previousType: previous ? coerceType(previous.attrs.elementType) : null,
			previousHasText: (previous?.content.size ?? 0) > 0,
			knownCharacters
		});

		/*
		 * A selection worth acting on is one that spans text inside a single
		 * block. Anything else - a caret, or a drag across several elements -
		 * has no single anchor to attach an annotation to.
		 */
		const size = Math.abs(sel.to - sel.from);
		passage =
			size > 0 && elementId
				? {
						elementId,
						sceneId: element?.sceneId ?? null,
						text: state.doc.textBetween(sel.from, sel.to, ' ')
					}
				: null;

		keepCaretAtEyeLevel();
	}

	function acceptSuggestion(item: SuggestionItem, advanceCharacter = false): void {
		if (!editor) return;
		const resolved = editor.state.selection.$from;
		const start = resolved.start();
		const end = resolved.end();
		const elementId = currentElementId();
		const kind = menu.kind;
		dismissedSuggestionKey = `${elementId ?? ''}:${coerceType(resolved.parent.attrs.elementType)}:${item.value}`;
		closeSuggestions();
		editor
			.chain()
			.focus()
			.command(({ tr, dispatch }) => {
				if (dispatch) tr.insertText(item.value, start, end);
				return true;
			})
			.run();
		if (advanceCharacter && (kind === 'character' || kind === 'character-extension')) {
			editor.commands.splitScreenplayBlock('dialogue');
		}
	}

	function chooseElement(item: ScreenplayElementCommand): void {
		if (!editor) return;
		closeCommandMenu();
		editor.chain().focus().applyScreenplayElement(scopedElementType(item.type)).run();
	}

	function handleCommandMenuKey(event: KeyboardEvent): boolean {
		if (!commandMenu.open) return false;
		const count = commandMenu.items.length;
		if (event.key === 'ArrowDown' && count > 0) {
			commandMenu = { ...commandMenu, activeIndex: (commandMenu.activeIndex + 1) % count };
			return true;
		}
		if (event.key === 'ArrowUp' && count > 0) {
			commandMenu = {
				...commandMenu,
				activeIndex: (commandMenu.activeIndex - 1 + count) % count
			};
			return true;
		}
		if ((event.key === 'Enter' || event.key === 'Tab') && count > 0) {
			const item = commandMenu.items[commandMenu.activeIndex];
			if (item) chooseElement(item);
			return true;
		}
		if (event.key === 'Escape') {
			closeCommandMenu();
			return true;
		}
		if (event.key === 'Backspace') {
			filterCommandMenu(commandMenu.query.slice(0, -1));
			return true;
		}
		if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			filterCommandMenu(`${commandMenu.query}${event.key}`);
			return true;
		}
		return false;
	}

	function handleSuggestionKey(event: KeyboardEvent): boolean {
		if (!menu.open) return false;
		if (
			event.key === 'Enter' &&
			currentBlockText().trim().length === 0 &&
			!menu.kind.startsWith('character')
		) {
			closeSuggestions();
			return handleSmartKey(event);
		}
		if (event.key === 'ArrowDown' && menu.items.length > 0) {
			menu = { ...menu, activeIndex: (menu.activeIndex + 1) % menu.items.length };
			return true;
		}
		if (event.key === 'ArrowUp' && menu.items.length > 0) {
			menu = {
				...menu,
				activeIndex: (menu.activeIndex - 1 + menu.items.length) % menu.items.length
			};
			return true;
		}
		if ((event.key === 'Enter' || event.key === 'Tab') && menu.items.length > 0) {
			const item = menu.items[menu.activeIndex];
			if (!item) return false;
			const comparable = (value: string) =>
				value
					.trim()
					.toUpperCase()
					.replace(/[\u2013\u2014]/gu, '-')
					.replace(/\s+/gu, ' ');
			const same = comparable(item.value) === comparable(currentBlockText());
			if (same && event.key === 'Enter') {
				closeSuggestions();
				return false;
			}
			acceptSuggestion(item, event.key === 'Enter');
			return true;
		}
		if (event.key === 'Escape') {
			const wasEmptyCharacter =
				menu.kind.startsWith('character') && currentBlockText().trim().length === 0;
			closeSuggestions();
			if (wasEmptyCharacter) queueMicrotask(() => openElementMenu('character'));
			return true;
		}
		return false;
	}

	function handleSmartKey(event: KeyboardEvent): boolean {
		if (!editor) return false;
		if (scope.kind === 'scene' && (event.ctrlKey || event.metaKey) && event.key === '1') {
			editor.chain().focus().applyScreenplayElement('action').run();
			return true;
		}
		const resolved = editor.state.selection.$from;
		const type = coerceType(resolved.parent.attrs.elementType);
		const isEmpty = resolved.parent.content.size === 0;

		if (matches(event, shortcut('elementMenu').chord)) {
			openElementMenu(
				type === 'dialogue' ? 'character' : (type as ScreenplayElementCommand['type'])
			);
			return true;
		}

		/*
		 * The writer's override for automatic formatting.
		 *
		 * Cadence infers the element type as they write; this is how they say it
		 * guessed wrong, without leaving the keyboard or opening a menu. It applies
		 * the next type directly rather than opening the chooser, because the writer
		 * who reaches for it already knows what they want. Shift is spent inside the
		 * chord, so Shift+Tab remains the way to cycle backwards.
		 */
		if (matches(event, shortcut('cycleElementForward').chord)) {
			editor.chain().focus().applyScreenplayElement(cycleElementType(type, 'forward')).run();
			return true;
		}

		/*
		 * Reformat the finished line, on the way out of it.
		 *
		 * Enter is the only moment automatic formatting is allowed to change an
		 * element type, because it is the only moment the writer is demonstrably
		 * done with the line. Reformatting mid-word would move text under a
		 * cursor that is still in it.
		 *
		 * Strong readings only. A writer who typed a slugline into an action block
		 * gets it fixed; a writer who typed MAN IN HAT, which is equally a cue and
		 * a shouted direction, is left alone. This returns false either way, so
		 * Enter goes on to do its ordinary job and one undo takes the whole thing
		 * back.
		 */
		if (event.key === 'Enter' && !event.shiftKey && !isEmpty && detection) {
			if (shouldAutoApply(detection) && detection.type !== type) {
				editor.chain().focus().setScreenplayBlockType(detection.type).run();
			}
		}

		if (event.key === 'Tab') {
			const direction = event.shiftKey ? 'backward' : 'forward';
			const initial = cycleElementType(type, direction);
			openElementMenu(
				[
					'scene_heading',
					'action',
					'character',
					'dialogue',
					'parenthetical',
					'transition'
				].includes(initial)
					? (initial as ScreenplayElementCommand['type'])
					: 'action'
			);
			return true;
		}

		if (event.key !== 'Enter') return false;
		if (event.shiftKey && type === 'dialogue') {
			const hardBreak = editor.state.schema.nodes.hardBreak.create();
			editor.view.dispatch(editor.state.tr.replaceSelectionWith(hardBreak).scrollIntoView());
			return true;
		}
		if (event.shiftKey) return false;

		if (isEmpty && type !== 'character') closeSuggestions();
		const resolution = resolveEnterAction(type, isEmpty);
		if (resolution.kind === 'open-elements') {
			openElementMenu(
				scopedElementType(resolution.initialType) as ScreenplayElementCommand['type']
			);
			return true;
		}
		if (resolution.kind === 'open-characters') {
			const text = resolved.parent.textBetween(0, resolved.parentOffset, '\n', '\n');
			updateSuggestions(type, text, 0, true);
			if (!menu.open) openElementMenu('character');
			return true;
		}

		editor.commands.splitScreenplayBlock(scopedElementType(resolution.type));
		if (resolution.openElements) queueMicrotask(() => openElementMenu('character'));
		return true;
	}

	function handleEditorKeyDown(event: KeyboardEvent): boolean {
		if ((event.ctrlKey || event.metaKey) && /^[1-6]$/u.test(event.key)) closeMenus();
		return handleCommandMenuKey(event) || handleSuggestionKey(event) || handleSmartKey(event);
	}

	function scrollToScene(headingElementId: string): void {
		if (!editor) return;
		let target = -1;
		editor.state.doc.descendants((node, pos) => {
			if (node.type.name === 'screenplayBlock' && node.attrs.elementId === headingElementId) {
				target = pos + 1;
				return false;
			}
			return true;
		});
		if (target < 0) return;
		editor.chain().setTextSelection(target).scrollIntoView().focus().run();
		flashScene(headingElementId);
	}

	/**
	 * Say where the writer just landed, then stop saying it.
	 *
	 * Arriving from the outline puts the caret in the right place, which is the
	 * functional half; this is the half that answers "did it work". It is a brief
	 * wash on the heading rather than a selection, because a persistent highlight
	 * would be a second kind of selection sitting next to the real one and the
	 * writer would have to work out which was which.
	 *
	 * Reduced motion skips it entirely: the caret has already moved, and a flash
	 * is exactly the sort of thing that setting is asking not to see.
	 */
	function flashScene(headingElementId: string): void {
		if (typeof window === 'undefined') return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const node = host?.querySelector<HTMLElement>(
			`[data-element-id="${CSS.escape(headingElementId)}"]`
		);
		if (!node) return;

		if (flashTimer !== null) clearTimeout(flashTimer);
		flashedNode?.classList.remove('is-scene-flash');
		node.classList.add('is-scene-flash');
		flashedNode = node;
		flashTimer = setTimeout(() => {
			node.classList.remove('is-scene-flash');
			if (flashedNode === node) flashedNode = null;
			flashTimer = null;
		}, 1100);
	}

	function focusFirstWritingBlock(): void {
		if (!editor) return;
		let target = -1;
		if (restoreElementId) {
			editor.state.doc.descendants((node, pos) => {
				if (node.type.name === 'screenplayBlock' && node.attrs.elementId === restoreElementId) {
					target = pos + 1 + Math.min(Math.max(0, restoreOffset), node.content.size);
					return false;
				}
				return target < 0;
			});
		}
		editor.state.doc.descendants((node, pos) => {
			if (
				target < 0 &&
				node.type.name === 'screenplayBlock' &&
				['scene_heading', 'action'].includes(coerceType(node.attrs.elementType))
			) {
				target = pos + 1;
				return false;
			}
			return target < 0;
		});
		if (target < 0) target = 1;
		editor.chain().setTextSelection(target).scrollIntoView().focus().run();
	}

	onMount(() => {
		if (!host) return;
		editor = new Editor({
			element: host,
			extensions: screenplayExtensions,
			content: editorContent(),
			editorProps: {
				attributes: {
					class: 'screenplay-surface',
					role: 'textbox',
					'aria-multiline': 'true',
					'aria-label': ariaLabel,
					'aria-haspopup': 'listbox'
				},
				handleKeyDown: (_view, event) => handleEditorKeyDown(event)
			},
			onUpdate: () => {
				if (!editor) return;
				if (scope.kind === 'document') session.onEditorUpdate(editor.getJSON());
				else session.onScopedEditorUpdate(scope, editor.getJSON());
				scheduleNameRefresh();
				layoutRevision += 1;
				syncSelection();
			},
			onSelectionUpdate: () => syncSelection(),
			onBlur: () => setTimeout(closeMenus, 120)
		});

		session.registerBridge({
			setBlockType: (type) =>
				editor?.chain().focus().setScreenplayBlockType(scopedElementType(type)).run(),
			applyBlockType: (type) =>
				editor?.chain().focus().applyScreenplayElement(scopedElementType(type)).run(),
			openElementMenu: () => openElementMenu('action'),
			undo: () => editor?.chain().focus().undoScreenplay().run(),
			redo: () => editor?.chain().focus().redoScreenplay().run(),
			focus: () => editor?.commands.focus(undefined, { scrollIntoView: false }),
			scrollToScene
		});

		appliedReloadToken = session.reloadToken;
		focusFirstWritingBlock();
		restoringSelection = false;
		syncSelection();
		window.addEventListener('resize', repositionMenus);
		window.addEventListener('scroll', repositionMenus, true);

		return () => {
			window.removeEventListener('resize', repositionMenus);
			window.removeEventListener('scroll', repositionMenus, true);
			editor?.destroy();
			editor = null;
			session.unregisterBridge();
		};
	});

	$effect(() => {
		const token = session.reloadToken;
		if (editor && token !== appliedReloadToken) {
			appliedReloadToken = token;
			restoringSelection = true;
			editor.commands.setContent(editorContent(), { emitUpdate: false });
			requestAnimationFrame(() => {
				if (!editor) return;
				focusFirstWritingBlock();
				restoringSelection = false;
				syncSelection();
			});
		}
	});

	$effect(() => {
		void menu.open;
		void menu.activeIndex;
		void commandMenu.open;
		void commandMenu.activeIndex;
		queueMicrotask(() => {
			const dom = editor?.view.dom;
			if (!dom) return;
			if (commandMenu.open) {
				dom.setAttribute('aria-controls', 'screenplay-element-menu');
				const active = commandMenu.items[commandMenu.activeIndex];
				if (active)
					dom.setAttribute('aria-activedescendant', `screenplay-element-option-${active.type}`);
				else dom.removeAttribute('aria-activedescendant');
			} else if (menu.open) {
				dom.setAttribute('aria-controls', 'screenplay-suggestion-menu');
				if (menu.items[menu.activeIndex]) {
					dom.setAttribute(
						'aria-activedescendant',
						`screenplay-suggestion-option-${menu.activeIndex}`
					);
				} else dom.removeAttribute('aria-activedescendant');
			} else {
				dom.removeAttribute('aria-controls');
				dom.removeAttribute('aria-activedescendant');
			}
		});
	});
</script>

<div class="screenplay-frame">
	<div bind:this={host} class="screenplay-page" data-testid="screenplay-page"></div>
	<AnnotationLayer
		{host}
		projectId={session.project.id}
		documentId={session.document.id}
		revision={layoutRevision}
		selection={passage}
	/>
	<ElementIndicator
		current={session.selection.elementType}
		{detection}
		overrideHint={shortcut('cycleElementForward').display}
		onapply={(type) => editor?.chain().focus().applyScreenplayElement(type).run()}
	/>
</div>

<span class="sr-only" aria-live="polite"
	>Current element: {elementLabel(session.selection.elementType)}</span
>

{#if commandMenu.open}
	<ElementCommandMenu
		items={commandMenu.items}
		activeIndex={commandMenu.activeIndex}
		query={commandMenu.query}
		x={commandMenu.x}
		y={commandMenu.y}
		above={commandMenu.above}
		maxHeight={commandMenu.maxHeight}
		onselect={chooseElement}
		onhover={(index) => (commandMenu = { ...commandMenu, activeIndex: index })}
	/>
{:else if menu.open}
	{#if menu.kind === 'character' || menu.kind === 'character-extension'}
		<CharacterSuggestionMenu
			items={menu.items}
			activeIndex={menu.activeIndex}
			x={menu.x}
			y={menu.y}
			above={menu.above}
			maxHeight={menu.maxHeight}
			onselect={(item) => acceptSuggestion(item)}
			onhover={(index) => (menu = { ...menu, activeIndex: index })}
		/>
	{:else if menu.kind === 'transition'}
		<TransitionSuggestionMenu
			items={menu.items}
			activeIndex={menu.activeIndex}
			x={menu.x}
			y={menu.y}
			above={menu.above}
			maxHeight={menu.maxHeight}
			onselect={(item) => acceptSuggestion(item)}
			onhover={(index) => (menu = { ...menu, activeIndex: index })}
		/>
	{:else}
		<SceneHeadingSuggestionMenu
			title={menu.title}
			items={menu.items}
			activeIndex={menu.activeIndex}
			x={menu.x}
			y={menu.y}
			above={menu.above}
			maxHeight={menu.maxHeight}
			onselect={(item) => acceptSuggestion(item)}
			onhover={(index) => (menu = { ...menu, activeIndex: index })}
		/>
	{/if}
{/if}

<style>
	/*
	 * The positioning context for the margin indicator, and nothing else. It has
	 * no padding, background or size of its own, so wrapping the page in it
	 * cannot change where a single line of the screenplay sits.
	 */
	.screenplay-frame {
		position: relative;
	}

	/*
	 * Arriving from the outline. Indigo at low strength, fading out on its own,
	 * so it reads as "here" rather than as a second selection. `:global` because
	 * the node belongs to ProseMirror, not to this component's markup.
	 */
	.screenplay-frame :global(.is-scene-flash) {
		border-radius: var(--radius-sm);
		animation: cadence-scene-flash 1.1s var(--motion-ease-standard) forwards;
	}

	@keyframes cadence-scene-flash {
		from {
			background: color-mix(in srgb, var(--color-accent) 26%, transparent);
		}
		to {
			background: transparent;
		}
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
</style>
