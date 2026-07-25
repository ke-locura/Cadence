export const ELEMENT_TYPES = [
	'scene_heading',
	'action',
	'character',
	'dialogue',
	'parenthetical',
	'transition',
	'shot',
	'note',
	'act_break',
	'page_break',
	'title_page_field'
] as const;

export type ElementType = (typeof ELEMENT_TYPES)[number];

export const CHARACTER_EXTENSIONS = ['V.O.', 'O.S.', 'O.C.', "CONT'D", 'PRE-LAP'] as const;

export type CharacterExtension = (typeof CHARACTER_EXTENSIONS)[number];

export const INTERIOR_EXTERIOR = ['INT.', 'EXT.', 'INT./EXT.', 'EXT./INT.', 'I/E.'] as const;

export type InteriorExterior = (typeof INTERIOR_EXTERIOR)[number];

/** Scene-heading prefixes offered as autocomplete when a line begins a scene. */
export const SCENE_HEADING_PREFIXES = INTERIOR_EXTERIOR;

/** Time-of-day tokens suggested after the location segment of a scene heading. */
export const TIME_OF_DAY = [
	'DAY',
	'NIGHT',
	'DAWN',
	'DUSK',
	'SUNRISE',
	'SUNSET',
	'MORNING',
	'AFTERNOON',
	'NOON',
	'EVENING',
	'LATER',
	'CONTINUOUS',
	'MOMENTS LATER',
	'SAME TIME'
] as const;

export type TimeOfDay = (typeof TIME_OF_DAY)[number];

/** Canonical transition tokens. Trailing punctuation is part of the token. */
export const TRANSITIONS = [
	'CUT TO:',
	'FADE IN:',
	'FADE OUT.',
	'FADE TO:',
	'DISSOLVE TO:',
	'SMASH CUT TO:',
	'MATCH CUT TO:',
	'HARD CUT TO:',
	'JUMP CUT TO:',
	'WIPE TO:',
	'BACK TO:',
	'INTERCUT WITH:',
	'FADE TO BLACK.',
	'END FLASHBACK.',
	'IRIS OUT.'
] as const;

export type Transition = (typeof TRANSITIONS)[number];

export const ALIGNMENTS = ['left', 'center', 'right'] as const;

export type Alignment = (typeof ALIGNMENTS)[number];

export const NOTE_KINDS = ['general', 'production', 'revision'] as const;

export type NoteKind = (typeof NOTE_KINDS)[number];

export const TITLE_PAGE_FIELDS = [
	'title',
	'credit',
	'author',
	'source',
	'draft_date',
	'contact',
	'copyright',
	'custom'
] as const;

export type TitlePageFieldName = (typeof TITLE_PAGE_FIELDS)[number];

export const SCENE_STATUSES = ['draft', 'complete', 'removed'] as const;

export type SceneStatus = (typeof SCENE_STATUSES)[number];

/**
 * Scene Card writing-progress status. Deliberately separate from
 * `SceneStatus` above, which is a production/inclusion flag ("is this scene
 * in or cut from the script") already surfaced in the Bound Script scene
 * inspector. `CardStatus` tracks how far a scene has come in Scene Card mode.
 */
export const CARD_STATUSES = ['idea', 'draft', 'revised', 'complete'] as const;

export type CardStatus = (typeof CARD_STATUSES)[number];

export const LOCATION_USAGES = ['interior', 'exterior', 'both', 'unknown'] as const;

export type LocationUsage = (typeof LOCATION_USAGES)[number];

export const TEXT_DIRECTIONS = ['ltr', 'rtl'] as const;

export type TextDirection = (typeof TEXT_DIRECTIONS)[number];

export const SCHEMA_VERSION = 1;
