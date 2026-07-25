import { z } from 'zod';

const id = z.string().min(1);
const isoDatetime = z.iso.datetime();
const optionalAnchorId = id.nullable().optional().default(null);
const optionalOffset = z.number().int().nonnegative().nullable().optional().default(null);

export const SCRIPT_COMMENT_STATUSES = ['open', 'resolved'] as const;
export type ScriptCommentStatus = (typeof SCRIPT_COMMENT_STATUSES)[number];

export const SCRIPT_COMMENT_BODY_MAX_LENGTH = 4_000;
export const SCRIPT_COMMENT_AUTHOR_NAME_MAX_LENGTH = 120;

const commentBody = z
	.string()
	.trim()
	.min(1, 'Write a comment before posting.')
	.max(
		SCRIPT_COMMENT_BODY_MAX_LENGTH,
		`Comments must be ${SCRIPT_COMMENT_BODY_MAX_LENGTH} characters or fewer.`
	);

const authorName = z
	.string()
	.trim()
	.min(1, 'A local author name is required.')
	.max(
		SCRIPT_COMMENT_AUTHOR_NAME_MAX_LENGTH,
		`Author names must be ${SCRIPT_COMMENT_AUTHOR_NAME_MAX_LENGTH} characters or fewer.`
	);

function validateRange(
	value: { elementId: string | null; rangeStart: number | null; rangeEnd: number | null },
	ctx: z.RefinementCtx
): void {
	const hasStart = value.rangeStart !== null;
	const hasEnd = value.rangeEnd !== null;
	if (hasStart !== hasEnd) {
		ctx.addIssue({
			code: 'custom',
			message: 'Comment ranges require both a start and an end offset.',
			path: hasStart ? ['rangeEnd'] : ['rangeStart']
		});
		return;
	}
	if (value.rangeStart !== null && value.rangeEnd !== null) {
		if (value.elementId === null) {
			ctx.addIssue({
				code: 'custom',
				message: 'A text range must be anchored to a screenplay element.',
				path: ['elementId']
			});
		}
		if (value.rangeEnd <= value.rangeStart) {
			ctx.addIssue({
				code: 'custom',
				message: 'A comment range must end after it starts.',
				path: ['rangeEnd']
			});
		}
	}
}

export const scriptCommentSchema = z
	.object({
		id,
		projectId: id,
		documentId: id,
		sceneId: id.nullable(),
		elementId: id.nullable(),
		rangeStart: z.number().int().nonnegative().nullable(),
		rangeEnd: z.number().int().nonnegative().nullable(),
		body: commentBody,
		authorId: id,
		authorName,
		createdAt: isoDatetime,
		updatedAt: isoDatetime,
		status: z.enum(SCRIPT_COMMENT_STATUSES),
		resolvedAt: isoDatetime.nullable(),
		threadId: id,
		parentId: id.nullable(),
		version: z.number().int().positive()
	})
	.superRefine((comment, ctx) => {
		validateRange(comment, ctx);
		if (comment.parentId === comment.id) {
			ctx.addIssue({
				code: 'custom',
				message: 'A comment cannot be its own parent.',
				path: ['parentId']
			});
		}
		if (comment.parentId === null && comment.threadId !== comment.id) {
			ctx.addIssue({
				code: 'custom',
				message: 'A root comment must identify its own thread.',
				path: ['threadId']
			});
		}
		if (comment.status === 'open' && comment.resolvedAt !== null) {
			ctx.addIssue({
				code: 'custom',
				message: 'Open comments cannot have a resolution timestamp.',
				path: ['resolvedAt']
			});
		}
		if (comment.status === 'resolved' && comment.resolvedAt === null) {
			ctx.addIssue({
				code: 'custom',
				message: 'Resolved comments require a resolution timestamp.',
				path: ['resolvedAt']
			});
		}
	});

export type ScriptComment = z.infer<typeof scriptCommentSchema>;

export const createScriptCommentInputSchema = z
	.object({
		projectId: id,
		documentId: id,
		sceneId: optionalAnchorId,
		elementId: optionalAnchorId,
		rangeStart: optionalOffset,
		rangeEnd: optionalOffset,
		body: commentBody,
		authorId: id,
		authorName,
		parentId: optionalAnchorId
	})
	.superRefine(validateRange);

export type CreateScriptCommentInput = z.input<typeof createScriptCommentInputSchema>;
export type ValidatedCreateScriptCommentInput = z.output<typeof createScriptCommentInputSchema>;

export const updateScriptCommentInputSchema = z.object({
	body: commentBody,
	expectedVersion: z.number().int().positive().optional()
});

export type UpdateScriptCommentInput = z.input<typeof updateScriptCommentInputSchema>;
