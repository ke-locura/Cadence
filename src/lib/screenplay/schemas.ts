import { z } from 'zod';
import {
	ALIGNMENTS,
	CARD_STATUSES,
	CHARACTER_EXTENSIONS,
	ELEMENT_TYPES,
	INTERIOR_EXTERIOR,
	LOCATION_USAGES,
	NOTE_KINDS,
	SCENE_STATUSES,
	TEXT_DIRECTIONS,
	TITLE_PAGE_FIELDS
} from './constants';

const id = z.string().min(1);
const isoDatetime = z.iso.datetime();
const outlineText = z.string().max(50_000);
const takeawayText = z.string().trim().min(1).max(2_000);

export const DRAFTING_STYLE_SAMPLE_LIMIT = 8;
export const DRAFTING_STYLE_SAMPLE_TEXT_LIMIT = 20_000;

export const draftingStyleSampleSchema = z.object({
	id,
	label: z.string().trim().min(1).max(120),
	fountain: z.string().min(1).max(DRAFTING_STYLE_SAMPLE_TEXT_LIMIT),
	approved: z.boolean().default(false)
});

export const documentDraftingSettingsSchema = z.object({
	storyContext: outlineText.default(''),
	styleSamples: z
		.array(draftingStyleSampleSchema)
		.max(DRAFTING_STYLE_SAMPLE_LIMIT)
		.readonly()
		.default([])
});

/**
 * Where a translated screenplay came from.
 *
 * Recorded on the copy so the writer can tell, months later, which of two
 * documents is the original and what produced the other one - including which
 * provider saw the text, which is a privacy fact and not only a provenance one.
 * Null on any screenplay that was written rather than translated, which is why
 * it defaults to null rather than being required.
 */
export const translationProvenanceSchema = z.object({
	sourceProjectId: z.string().min(1),
	sourceLanguage: z.string().min(1),
	targetLanguage: z.string().min(1),
	providerId: z.string().min(1),
	providerLabel: z.string().min(1),
	/** True when the screenplay never left the device to be translated. */
	onDevice: z.boolean(),
	mode: z.enum(['natural', 'faithful', 'localized']),
	translatedAt: isoDatetime,
	/** Passages Cadence flagged as likely to have lost something. */
	flaggedCount: z.number().int().nonnegative().default(0)
});

export const elementFormattingSchema = z.object({
	bold: z.boolean(),
	italic: z.boolean(),
	underline: z.boolean(),
	alignment: z.enum(ALIGNMENTS),
	revisionColor: z.string().nullable()
});

const baseElementShape = {
	id,
	text: z.string(),
	position: z.number().int().nonnegative(),
	sceneId: id.nullable(),
	characterId: id.nullable(),
	formatting: elementFormattingSchema,
	createdAt: isoDatetime,
	updatedAt: isoDatetime,
	revision: z.number().int().positive(),
	hidden: z.boolean(),
	archived: z.boolean()
};

export const baseElementSchema = z.object({
	type: z.enum(ELEMENT_TYPES),
	...baseElementShape
});

export const sceneHeadingElementSchema = z.object({
	type: z.literal('scene_heading'),
	...baseElementShape,
	metadata: z.object({
		interiorExterior: z.enum(INTERIOR_EXTERIOR).nullable(),
		location: z.string().nullable(),
		timeOfDay: z.string().nullable(),
		sceneNumber: z.string().nullable(),
		sceneNumberLocked: z.boolean(),
		summary: z.string().nullable(),
		keyTakeaways: z.array(takeawayText).max(64).default([]),
		cardNotes: outlineText.nullable().default(null),
		plannedCharacters: z.array(z.string().trim().min(1).max(120)).max(64).default([]),
		status: z.enum(SCENE_STATUSES),
		// Added after the original screenplay schema shipped. The default keeps
		// every existing local document and snapshot readable without a rewrite.
		cardStatus: z.enum(CARD_STATUSES).default('idea')
	})
});

export const actionElementSchema = z.object({
	type: z.literal('action'),
	...baseElementShape
});

export const characterElementSchema = z.object({
	type: z.literal('character'),
	...baseElementShape,
	metadata: z.object({
		name: z.string().min(1),
		extension: z.enum(CHARACTER_EXTENSIONS).nullable()
	})
});

export const dialogueElementSchema = z.object({
	type: z.literal('dialogue'),
	...baseElementShape,
	metadata: z.object({
		dualDialogueGroupId: id.nullable(),
		continuation: z.boolean()
	})
});

export const parentheticalElementSchema = z.object({
	type: z.literal('parenthetical'),
	...baseElementShape,
	characterId: id
});

export const transitionElementSchema = z.object({
	type: z.literal('transition'),
	...baseElementShape
});

export const shotElementSchema = z.object({
	type: z.literal('shot'),
	...baseElementShape
});

/**
 * Text centred on the page.
 *
 * A real element rather than an alignment flag on action, because it survives
 * as a distinct thing through Fountain (`> text <`), FDX and the PDF, and an
 * action block that happens to be centred would lose that on the first
 * round trip.
 */
export const centeredElementSchema = z.object({
	type: z.literal('centered'),
	...baseElementShape
});

/**
 * Song lyrics.
 *
 * Kept apart from dialogue on purpose. Lyrics are spoken by somebody but are
 * not a speech: they have their own printed convention, they should not be
 * counted as a character's dialogue in statistics, and forcing them into
 * dialogue would attribute a song to whoever spoke last.
 */
export const lyricsElementSchema = z.object({
	type: z.literal('lyrics'),
	...baseElementShape
});

/**
 * A structural heading: TEASER, ACT ONE, SEQUENCE A, whatever the writer uses.
 *
 * Writer-only. It organises the document and does not print, which is what
 * separates it from `act_break` - an act break is production information that
 * appears in the script. Depth mirrors Fountain's `#`, `##`, `###`.
 */
export const sectionElementSchema = z.object({
	type: z.literal('section'),
	...baseElementShape,
	metadata: z.object({
		depth: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1)
	})
});

export const noteElementSchema = z.object({
	type: z.literal('note'),
	...baseElementShape,
	metadata: z.object({
		noteKind: z.enum(NOTE_KINDS)
	})
});

export const actBreakElementSchema = z.object({
	type: z.literal('act_break'),
	...baseElementShape,
	metadata: z.object({
		actNumber: z.number().int().nullable(),
		label: z.string().nullable()
	})
});

export const pageBreakElementSchema = z.object({
	type: z.literal('page_break'),
	...baseElementShape,
	metadata: z.object({
		manual: z.boolean()
	})
});

export const titlePageFieldElementSchema = z.object({
	type: z.literal('title_page_field'),
	...baseElementShape,
	metadata: z.object({
		field: z.enum(TITLE_PAGE_FIELDS),
		label: z.string().nullable()
	})
});

export const screenplayElementSchema = z.discriminatedUnion('type', [
	sceneHeadingElementSchema,
	actionElementSchema,
	characterElementSchema,
	dialogueElementSchema,
	parentheticalElementSchema,
	transitionElementSchema,
	shotElementSchema,
	centeredElementSchema,
	lyricsElementSchema,
	sectionElementSchema,
	noteElementSchema,
	actBreakElementSchema,
	pageBreakElementSchema,
	titlePageFieldElementSchema
]);

export const scriptMetadataSchema = z.object({
	author: z.string().nullable(),
	draftDate: z.string().nullable(),
	estimatedRuntimeMinutes: z.number().nonnegative().nullable(),
	pageCount: z.number().int().nonnegative().nullable(),
	drafting: documentDraftingSettingsSchema.default({
		storyContext: '',
		styleSamples: []
	}),
	// Defaulted so every screenplay written before translation recorded its
	// provenance still parses, exactly as `drafting` above.
	translation: translationProvenanceSchema.nullable().default(null)
});

export const scriptDocumentSchema = z
	.object({
		id,
		projectId: id,
		title: z.string(),
		schemaVersion: z.number().int().positive(),
		revision: z.number().int().positive(),
		elements: z.array(screenplayElementSchema).readonly(),
		createdAt: isoDatetime,
		updatedAt: isoDatetime,
		language: z.string().min(1),
		direction: z.enum(TEXT_DIRECTIONS),
		metadata: scriptMetadataSchema
	})
	.superRefine((doc, ctx) => {
		const seenIds = new Set<string>();
		const seenPositions = new Set<number>();
		const sceneIds = new Set<string>();
		const headingSceneIds = new Set<string>();

		for (const element of doc.elements) {
			if (element.type === 'scene_heading' && element.sceneId !== null) {
				sceneIds.add(element.sceneId);
			}
		}

		doc.elements.forEach((element, index) => {
			if (seenIds.has(element.id)) {
				ctx.addIssue({
					code: 'custom',
					message: `Duplicate element id: ${element.id}`,
					path: ['elements', index, 'id']
				});
			}
			seenIds.add(element.id);

			if (seenPositions.has(element.position)) {
				ctx.addIssue({
					code: 'custom',
					message: `Duplicate element position: ${element.position}`,
					path: ['elements', index, 'position']
				});
			}
			seenPositions.add(element.position);

			if (element.sceneId !== null && !sceneIds.has(element.sceneId)) {
				ctx.addIssue({
					code: 'custom',
					message: `Element references unknown scene: ${element.sceneId}`,
					path: ['elements', index, 'sceneId']
				});
			}
		});

		const elementIndexById = new Map(doc.elements.map((element, index) => [element.id, index]));
		let currentSceneId: string | null = null;
		for (const element of [...doc.elements].sort((a, b) => a.position - b.position)) {
			const index = elementIndexById.get(element.id) ?? 0;
			if (element.type === 'scene_heading') {
				const sceneId = element.sceneId ?? element.id;
				if (headingSceneIds.has(sceneId)) {
					ctx.addIssue({
						code: 'custom',
						message: `Duplicate scene id: ${sceneId}`,
						path: ['elements', index, 'sceneId']
					});
				}
				headingSceneIds.add(sceneId);
				currentSceneId = sceneId;
				continue;
			}
			if (element.sceneId !== null && element.sceneId !== currentSceneId) {
				ctx.addIssue({
					code: 'custom',
					message: currentSceneId
						? `Element is not linked to its containing scene: ${currentSceneId}`
						: 'An element before the first scene cannot reference a scene.',
					path: ['elements', index, 'sceneId']
				});
			}
		}
	});

export const sceneSchema = z.object({
	id,
	headingElementId: id,
	number: z.string().nullable(),
	title: z.string().nullable(),
	location: z.string().nullable(),
	timeOfDay: z.string().nullable(),
	status: z.enum(SCENE_STATUSES),
	cardStatus: z.enum(CARD_STATUSES).default('idea'),
	summary: z.string().nullable(),
	keyTakeaways: z.array(takeawayText).max(64).default([]),
	cardNotes: outlineText.nullable().default(null),
	plannedCharacters: z.array(z.string().trim().min(1).max(120)).max(64).default([]),
	position: z.number().int().nonnegative(),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export const characterRelationshipSchema = z.object({
	characterId: id,
	relationship: z.string()
});

export const characterSchema = z.object({
	id,
	canonicalName: z.string().min(1),
	aliases: z.array(z.string()).readonly(),
	description: z.string().nullable(),
	age: z.string().nullable(),
	personalityNotes: z.string().nullable(),
	relationships: z.array(characterRelationshipSchema).readonly(),
	firstAppearanceSceneId: id.nullable(),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});

export const locationSchema = z.object({
	id,
	name: z.string().min(1),
	description: z.string().nullable(),
	usage: z.enum(LOCATION_USAGES),
	notes: z.string().nullable(),
	createdAt: isoDatetime,
	updatedAt: isoDatetime
});
