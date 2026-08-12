import type { z } from 'zod';
import type {
	actBreakElementSchema,
	actionElementSchema,
	baseElementSchema,
	centeredElementSchema,
	characterElementSchema,
	characterRelationshipSchema,
	characterSchema,
	dialogueElementSchema,
	documentDraftingSettingsSchema,
	draftingStyleSampleSchema,
	elementFormattingSchema,
	locationSchema,
	lyricsElementSchema,
	noteElementSchema,
	pageBreakElementSchema,
	parentheticalElementSchema,
	sceneHeadingElementSchema,
	sceneSchema,
	sectionElementSchema,
	scriptDocumentSchema,
	scriptMetadataSchema,
	screenplayElementSchema,
	shotElementSchema,
	titlePageFieldElementSchema,
	transitionElementSchema
} from './schemas';

export type ElementFormatting = z.infer<typeof elementFormattingSchema>;
export type BaseElement = z.infer<typeof baseElementSchema>;

export type SceneHeadingElement = z.infer<typeof sceneHeadingElementSchema>;
export type ActionElement = z.infer<typeof actionElementSchema>;
export type CharacterElement = z.infer<typeof characterElementSchema>;
export type DialogueElement = z.infer<typeof dialogueElementSchema>;
export type ParentheticalElement = z.infer<typeof parentheticalElementSchema>;
export type TransitionElement = z.infer<typeof transitionElementSchema>;
export type ShotElement = z.infer<typeof shotElementSchema>;
export type CenteredElement = z.infer<typeof centeredElementSchema>;
export type LyricsElement = z.infer<typeof lyricsElementSchema>;
export type SectionElement = z.infer<typeof sectionElementSchema>;
export type NoteElement = z.infer<typeof noteElementSchema>;
export type ActBreakElement = z.infer<typeof actBreakElementSchema>;
export type PageBreakElement = z.infer<typeof pageBreakElementSchema>;
export type TitlePageFieldElement = z.infer<typeof titlePageFieldElementSchema>;

export type ScreenplayElement = z.infer<typeof screenplayElementSchema>;

export type SceneHeadingMetadata = SceneHeadingElement['metadata'];
export type CharacterMetadata = CharacterElement['metadata'];
export type DialogueMetadata = DialogueElement['metadata'];
export type NoteMetadata = NoteElement['metadata'];
export type SectionMetadata = SectionElement['metadata'];
export type ActBreakMetadata = ActBreakElement['metadata'];
export type PageBreakMetadata = PageBreakElement['metadata'];
export type TitlePageFieldMetadata = TitlePageFieldElement['metadata'];

export type ScriptMetadata = z.infer<typeof scriptMetadataSchema>;
export type DocumentDraftingSettings = z.infer<typeof documentDraftingSettingsSchema>;
export type DraftingStyleSample = z.infer<typeof draftingStyleSampleSchema>;
export type ScriptDocument = z.infer<typeof scriptDocumentSchema>;

export type Scene = z.infer<typeof sceneSchema>;
export type Character = z.infer<typeof characterSchema>;
export type CharacterRelationship = z.infer<typeof characterRelationshipSchema>;
export type Location = z.infer<typeof locationSchema>;
