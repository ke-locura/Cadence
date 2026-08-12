import { SCHEMA_VERSION, type ElementType, type TextDirection } from './constants';
import type {
	ActBreakElement,
	ActBreakMetadata,
	ActionElement,
	BaseElement,
	CenteredElement,
	CharacterElement,
	CharacterMetadata,
	DialogueElement,
	DialogueMetadata,
	LyricsElement,
	ElementFormatting,
	NoteElement,
	NoteMetadata,
	PageBreakElement,
	PageBreakMetadata,
	ParentheticalElement,
	ScreenplayElement,
	ScriptDocument,
	ScriptMetadata,
	SceneHeadingElement,
	SceneHeadingMetadata,
	SectionElement,
	SectionMetadata,
	ShotElement,
	TitlePageFieldElement,
	TitlePageFieldMetadata,
	TransitionElement
} from './types';
import { generateId } from '$lib/util/id';

function nowIso(): string {
	return new Date().toISOString();
}

function defaultFormatting(overrides?: Partial<ElementFormatting>): ElementFormatting {
	return {
		bold: false,
		italic: false,
		underline: false,
		alignment: 'left',
		revisionColor: null,
		...overrides
	};
}

export interface BaseElementOverrides {
	id?: string;
	text?: string;
	position?: number;
	sceneId?: string | null;
	characterId?: string | null;
	formatting?: Partial<ElementFormatting>;
	createdAt?: string;
	updatedAt?: string;
	revision?: number;
	hidden?: boolean;
	archived?: boolean;
}

export function createBaseElement(
	type: ElementType,
	overrides: BaseElementOverrides = {}
): BaseElement {
	const timestamp = overrides.createdAt ?? nowIso();
	return {
		id: overrides.id ?? generateId(),
		type,
		text: overrides.text ?? '',
		position: overrides.position ?? 0,
		sceneId: overrides.sceneId ?? null,
		characterId: overrides.characterId ?? null,
		formatting: defaultFormatting(overrides.formatting),
		createdAt: timestamp,
		updatedAt: overrides.updatedAt ?? timestamp,
		revision: overrides.revision ?? 1,
		hidden: overrides.hidden ?? false,
		archived: overrides.archived ?? false
	};
}

export function createSceneHeading(
	overrides: BaseElementOverrides & { metadata?: Partial<SceneHeadingMetadata> } = {}
): SceneHeadingElement {
	return {
		...createBaseElement('scene_heading', overrides),
		type: 'scene_heading',
		metadata: {
			interiorExterior: 'INT.',
			location: null,
			timeOfDay: null,
			sceneNumber: null,
			sceneNumberLocked: false,
			summary: null,
			keyTakeaways: [],
			cardNotes: null,
			plannedCharacters: [],
			status: 'draft',
			cardStatus: 'idea',
			...overrides.metadata
		}
	};
}

export function createAction(overrides: BaseElementOverrides = {}): ActionElement {
	return { ...createBaseElement('action', overrides), type: 'action' };
}

export function createCharacterCue(
	overrides: BaseElementOverrides & { metadata?: Partial<CharacterMetadata> } = {}
): CharacterElement {
	return {
		...createBaseElement('character', overrides),
		type: 'character',
		metadata: { name: 'CHARACTER', extension: null, ...overrides.metadata }
	};
}

export function createDialogue(
	overrides: BaseElementOverrides & { metadata?: Partial<DialogueMetadata> } = {}
): DialogueElement {
	return {
		...createBaseElement('dialogue', overrides),
		type: 'dialogue',
		metadata: { dualDialogueGroupId: null, continuation: false, ...overrides.metadata }
	};
}

export function createParenthetical(overrides: BaseElementOverrides = {}): ParentheticalElement {
	const base = createBaseElement('parenthetical', overrides);
	return {
		...base,
		type: 'parenthetical',
		characterId: base.characterId ?? generateId()
	};
}

export function createTransition(overrides: BaseElementOverrides = {}): TransitionElement {
	return { ...createBaseElement('transition', overrides), type: 'transition' };
}

export function createShot(overrides: BaseElementOverrides = {}): ShotElement {
	return { ...createBaseElement('shot', overrides), type: 'shot' };
}

export function createCentered(overrides: BaseElementOverrides = {}): CenteredElement {
	return { ...createBaseElement('centered', overrides), type: 'centered' };
}

export function createLyrics(overrides: BaseElementOverrides = {}): LyricsElement {
	return { ...createBaseElement('lyrics', overrides), type: 'lyrics' };
}

export function createSection(
	overrides: BaseElementOverrides & { metadata?: Partial<SectionMetadata> } = {}
): SectionElement {
	return {
		...createBaseElement('section', overrides),
		type: 'section',
		metadata: { depth: 1, ...overrides.metadata }
	};
}

export function createNote(
	overrides: BaseElementOverrides & { metadata?: Partial<NoteMetadata> } = {}
): NoteElement {
	return {
		...createBaseElement('note', overrides),
		type: 'note',
		metadata: { noteKind: 'general', ...overrides.metadata }
	};
}

export function createActBreak(
	overrides: BaseElementOverrides & { metadata?: Partial<ActBreakMetadata> } = {}
): ActBreakElement {
	return {
		...createBaseElement('act_break', overrides),
		type: 'act_break',
		metadata: { actNumber: null, label: null, ...overrides.metadata }
	};
}

export function createPageBreak(
	overrides: BaseElementOverrides & { metadata?: Partial<PageBreakMetadata> } = {}
): PageBreakElement {
	return {
		...createBaseElement('page_break', overrides),
		type: 'page_break',
		metadata: { manual: true, ...overrides.metadata }
	};
}

export function createTitlePageField(
	overrides: BaseElementOverrides & { metadata?: Partial<TitlePageFieldMetadata> } = {}
): TitlePageFieldElement {
	return {
		...createBaseElement('title_page_field', overrides),
		type: 'title_page_field',
		metadata: { field: 'title', label: null, ...overrides.metadata }
	};
}

/** Build the correct typed element for a given element type with default metadata. */
export function createElementOfType(
	type: ElementType,
	overrides: BaseElementOverrides = {}
): ScreenplayElement {
	switch (type) {
		case 'scene_heading':
			return createSceneHeading(overrides);
		case 'action':
			return createAction(overrides);
		case 'character':
			return createCharacterCue(overrides);
		case 'dialogue':
			return createDialogue(overrides);
		case 'parenthetical':
			return createParenthetical(overrides);
		case 'transition':
			return createTransition(overrides);
		case 'shot':
			return createShot(overrides);
		case 'centered':
			return createCentered(overrides);
		case 'lyrics':
			return createLyrics(overrides);
		case 'section':
			return createSection(overrides);
		case 'note':
			return createNote(overrides);
		case 'act_break':
			return createActBreak(overrides);
		case 'page_break':
			return createPageBreak(overrides);
		case 'title_page_field':
			return createTitlePageField(overrides);
	}
}

export interface ScriptDocumentOverrides {
	id?: string;
	projectId?: string;
	title?: string;
	schemaVersion?: number;
	revision?: number;
	elements?: readonly ScreenplayElement[];
	createdAt?: string;
	updatedAt?: string;
	language?: string;
	direction?: TextDirection;
	metadata?: Partial<ScriptMetadata>;
}

export function createScriptDocument(overrides: ScriptDocumentOverrides = {}): ScriptDocument {
	const timestamp = overrides.createdAt ?? nowIso();
	return {
		id: overrides.id ?? generateId(),
		projectId: overrides.projectId ?? generateId(),
		title: overrides.title ?? 'Untitled',
		schemaVersion: overrides.schemaVersion ?? SCHEMA_VERSION,
		revision: overrides.revision ?? 1,
		elements: overrides.elements ?? [],
		createdAt: timestamp,
		updatedAt: overrides.updatedAt ?? timestamp,
		language: overrides.language ?? 'en',
		direction: overrides.direction ?? 'ltr',
		metadata: {
			author: null,
			draftDate: null,
			estimatedRuntimeMinutes: null,
			pageCount: null,
			// Null because a screenplay made here was written, not translated.
			translation: null,
			drafting: {
				storyContext: '',
				styleSamples: []
			},
			...overrides.metadata
		}
	};
}
