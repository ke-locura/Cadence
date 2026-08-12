import { z } from 'zod';
import {
	actionElementSchema,
	actBreakElementSchema,
	characterElementSchema,
	characterRelationshipSchema,
	characterSchema,
	dialogueElementSchema,
	elementFormattingSchema,
	locationSchema,
	noteElementSchema,
	pageBreakElementSchema,
	parentheticalElementSchema,
	centeredElementSchema,
	lyricsElementSchema,
	sceneHeadingElementSchema,
	sectionElementSchema,
	scriptDocumentSchema,
	shotElementSchema,
	titlePageFieldElementSchema,
	transitionElementSchema
} from '$lib/screenplay/schemas';
import { SCHEMA_VERSION } from '$lib/screenplay/constants';
import { scriptCommentSchema } from '$lib/comments/types';
import {
	PROJECT_AUTHOR_MAX_LENGTH,
	PROJECT_FORMATS,
	PROJECT_STATUSES,
	PROJECT_TITLE_MAX_LENGTH,
	WRITING_MODES,
	projectNoteSchema
} from '$lib/project/types';
import { CARD_STATUSES } from '$lib/screenplay/constants';
import { snapshotSchema, writingSessionSchema } from '$lib/db/cadence-db';
import {
	CADENCE_ARCHIVE_LIMITS,
	CADENCE_FORMAT_VERSION,
	CADENCE_PROJECT_FORMAT,
	CADENCE_PROJECT_TYPE
} from './constants';

const archiveIdSchema = z.string().min(1).max(CADENCE_ARCHIVE_LIMITS.idLength);
const nullableArchiveIdSchema = archiveIdSchema.nullable();
const boundedTextSchema = z.string().max(CADENCE_ARCHIVE_LIMITS.elementTextLength);
const boundedFormattingSchema = elementFormattingSchema.strict();

const boundedElementFields = {
	id: archiveIdSchema,
	text: boundedTextSchema,
	sceneId: nullableArchiveIdSchema,
	characterId: nullableArchiveIdSchema,
	formatting: boundedFormattingSchema
};

const strictSceneHeadingElementSchema = sceneHeadingElementSchema
	.extend({
		...boundedElementFields,
		metadata: sceneHeadingElementSchema.shape.metadata.strict()
	})
	.strict();
const strictActionElementSchema = actionElementSchema.extend(boundedElementFields).strict();
const strictCharacterElementSchema = characterElementSchema
	.extend({
		...boundedElementFields,
		metadata: characterElementSchema.shape.metadata.strict()
	})
	.strict();
const strictDialogueElementSchema = dialogueElementSchema
	.extend({
		...boundedElementFields,
		metadata: dialogueElementSchema.shape.metadata
			.extend({ dualDialogueGroupId: nullableArchiveIdSchema })
			.strict()
	})
	.strict();
const strictParentheticalElementSchema = parentheticalElementSchema
	.extend({ ...boundedElementFields, characterId: archiveIdSchema })
	.strict();
const strictTransitionElementSchema = transitionElementSchema.extend(boundedElementFields).strict();
const strictShotElementSchema = shotElementSchema.extend(boundedElementFields).strict();
const strictCenteredElementSchema = centeredElementSchema.extend(boundedElementFields).strict();
const strictLyricsElementSchema = lyricsElementSchema.extend(boundedElementFields).strict();
const strictSectionElementSchema = sectionElementSchema
	.extend({
		...boundedElementFields,
		metadata: sectionElementSchema.shape.metadata.strict()
	})
	.strict();
const strictNoteElementSchema = noteElementSchema
	.extend({
		...boundedElementFields,
		metadata: noteElementSchema.shape.metadata.strict()
	})
	.strict();
const strictActBreakElementSchema = actBreakElementSchema
	.extend({
		...boundedElementFields,
		metadata: actBreakElementSchema.shape.metadata.strict()
	})
	.strict();
const strictPageBreakElementSchema = pageBreakElementSchema
	.extend({
		...boundedElementFields,
		metadata: pageBreakElementSchema.shape.metadata.strict()
	})
	.strict();
const strictTitlePageFieldElementSchema = titlePageFieldElementSchema
	.extend({
		...boundedElementFields,
		metadata: titlePageFieldElementSchema.shape.metadata.strict()
	})
	.strict();

export const cadenceScreenplayElementSchema = z.discriminatedUnion('type', [
	strictSceneHeadingElementSchema,
	strictActionElementSchema,
	strictCharacterElementSchema,
	strictDialogueElementSchema,
	strictParentheticalElementSchema,
	strictTransitionElementSchema,
	strictShotElementSchema,
	strictCenteredElementSchema,
	strictLyricsElementSchema,
	strictSectionElementSchema,
	strictNoteElementSchema,
	strictActBreakElementSchema,
	strictPageBreakElementSchema,
	strictTitlePageFieldElementSchema
]);

export const cadenceScreenplaySchema = z
	.strictObject({
		...scriptDocumentSchema.shape,
		id: archiveIdSchema,
		projectId: archiveIdSchema,
		title: z.string().max(PROJECT_TITLE_MAX_LENGTH),
		schemaVersion: z.literal(SCHEMA_VERSION),
		elements: z
			.array(cadenceScreenplayElementSchema)
			.max(CADENCE_ARCHIVE_LIMITS.elementCount)
			.readonly(),
		language: z.string().min(1).max(64),
		metadata: scriptDocumentSchema.shape.metadata.strict()
	})
	.superRefine((document, ctx) => {
		const canonical = scriptDocumentSchema.safeParse(document);
		if (!canonical.success) {
			ctx.addIssue({
				code: 'custom',
				message: canonical.error.issues[0]?.message ?? 'Invalid canonical screenplay.'
			});
		}
	});

export const cadenceManifestHeaderSchema = z.object({
	format: z.string(),
	formatVersion: z.number().int(),
	projectType: z.string()
});

export const cadenceManifestSchema = z.strictObject({
	format: z.literal(CADENCE_PROJECT_FORMAT),
	formatVersion: z.literal(CADENCE_FORMAT_VERSION),
	applicationVersion: z.string().min(1).max(CADENCE_ARCHIVE_LIMITS.applicationVersionLength),
	projectId: archiveIdSchema,
	projectType: z.literal(CADENCE_PROJECT_TYPE),
	projectFormat: z.enum(PROJECT_FORMATS),
	projectStatus: z.enum(PROJECT_STATUSES),
	title: z.string().min(1).max(PROJECT_TITLE_MAX_LENGTH),
	author: z.string().max(PROJECT_AUTHOR_MAX_LENGTH).nullable(),
	createdAt: z.iso.datetime(),
	updatedAt: z.iso.datetime(),
	exportedAt: z.iso.datetime(),
	assets: z.array(z.never()).length(0)
});

const strictProjectNoteSchema = projectNoteSchema
	.extend({
		id: archiveIdSchema,
		projectId: archiveIdSchema,
		body: z.string().max(2 * 1024 * 1024)
	})
	.strict();

const strictScriptCommentSchema = z
	.strictObject({
		...scriptCommentSchema.shape,
		id: archiveIdSchema,
		projectId: archiveIdSchema,
		documentId: archiveIdSchema,
		sceneId: nullableArchiveIdSchema,
		elementId: nullableArchiveIdSchema,
		authorId: archiveIdSchema,
		threadId: archiveIdSchema,
		parentId: nullableArchiveIdSchema
	})
	.superRefine((comment, ctx) => {
		const canonical = scriptCommentSchema.safeParse(comment);
		if (!canonical.success) {
			ctx.addIssue({
				code: 'custom',
				message: canonical.error.issues[0]?.message ?? 'Invalid screenplay comment.'
			});
		}
	});

const strictCharacterRelationshipSchema = characterRelationshipSchema
	.extend({ characterId: archiveIdSchema, relationship: z.string().max(2_000) })
	.strict();
const strictCharacterSchema = characterSchema
	.extend({
		id: archiveIdSchema,
		canonicalName: z.string().min(1).max(240),
		aliases: z.array(z.string().max(240)).max(1_000).readonly(),
		description: z
			.string()
			.max(64 * 1024)
			.nullable(),
		age: z.string().max(120).nullable(),
		personalityNotes: z
			.string()
			.max(256 * 1024)
			.nullable(),
		relationships: z.array(strictCharacterRelationshipSchema).max(2_000).readonly(),
		firstAppearanceSceneId: nullableArchiveIdSchema
	})
	.strict();
const strictLocationSchema = locationSchema
	.extend({
		id: archiveIdSchema,
		name: z.string().min(1).max(500),
		description: z
			.string()
			.max(64 * 1024)
			.nullable(),
		notes: z
			.string()
			.max(256 * 1024)
			.nullable()
	})
	.strict();

export const cadenceEntitiesSchema = z.strictObject({
	schemaVersion: z.literal(CADENCE_FORMAT_VERSION),
	projectNote: strictProjectNoteSchema.nullable(),
	comments: z.array(strictScriptCommentSchema).max(CADENCE_ARCHIVE_LIMITS.commentCount),
	characters: z.array(strictCharacterSchema).max(CADENCE_ARCHIVE_LIMITS.characterCount),
	locations: z.array(strictLocationSchema).max(CADENCE_ARCHIVE_LIMITS.locationCount)
});

const workspaceInspectorSchema = z.enum([
	'outline',
	'characters',
	'locations',
	'notes',
	'history',
	'statistics'
]);

export const cadenceWorkspaceSchema = z.strictObject({
	schemaVersion: z.literal(CADENCE_FORMAT_VERSION),
	writingMode: z.enum(WRITING_MODES),
	activeSceneId: nullableArchiveIdSchema,
	activeElementId: nullableArchiveIdSchema,
	cursor: z
		.strictObject({
			elementId: archiveIdSchema,
			offset: z.number().int().nonnegative()
		})
		.nullable(),
	zoom: z.number().finite(),
	inspectorOpen: z.boolean(),
	activeInspector: workspaceInspectorSchema,
	sidebarCollapsed: z.literal(false),
	cardSegments: z
		.array(
			z.strictObject({
				sceneId: archiveIdSchema,
				breakBeforeElementIds: z
					.array(archiveIdSchema)
					.max(CADENCE_ARCHIVE_LIMITS.segmentBreakCount)
			})
		)
		.max(CADENCE_ARCHIVE_LIMITS.cardSegmentCount),
	cardStatusFilter: z.enum(CARD_STATUSES).nullable().default(null),
	cardDetailsOpen: z.boolean().default(false),
	cardNavigatorOpen: z.boolean().default(false),
	boundScrollTop: z.number().finite().nonnegative().default(0),
	cardScrollTop: z.number().finite().nonnegative().default(0),
	collapsedSceneIds: z.array(archiveIdSchema).max(CADENCE_ARCHIVE_LIMITS.elementCount)
});

const strictSnapshotSchema = snapshotSchema
	.extend({
		id: archiveIdSchema,
		documentId: archiveIdSchema,
		projectId: archiveIdSchema,
		label: z.string().max(120).nullable(),
		document: cadenceScreenplaySchema
	})
	.strict();
const strictWritingSessionSchema = writingSessionSchema
	.extend({ id: archiveIdSchema, projectId: archiveIdSchema })
	.strict();

export const cadenceHistorySchema = z.strictObject({
	schemaVersion: z.literal(CADENCE_FORMAT_VERSION),
	snapshots: z.array(strictSnapshotSchema).max(CADENCE_ARCHIVE_LIMITS.snapshotCount),
	writingSessions: z.array(strictWritingSessionSchema).max(CADENCE_ARCHIVE_LIMITS.sessionCount)
});

export const cadenceArchiveBundleSchema = z.strictObject({
	manifest: cadenceManifestSchema,
	screenplay: cadenceScreenplaySchema,
	entities: cadenceEntitiesSchema,
	workspace: cadenceWorkspaceSchema,
	history: cadenceHistorySchema
});

export type CadenceManifest = z.infer<typeof cadenceManifestSchema>;
export type CadenceScreenplay = z.infer<typeof cadenceScreenplaySchema>;
export type CadenceEntities = z.infer<typeof cadenceEntitiesSchema>;
export type CadenceWorkspace = z.infer<typeof cadenceWorkspaceSchema>;
export type CadenceHistory = z.infer<typeof cadenceHistorySchema>;
export type CadenceArchiveBundle = z.infer<typeof cadenceArchiveBundleSchema>;
export type CadenceArchiveBundleInput = z.input<typeof cadenceArchiveBundleSchema>;
