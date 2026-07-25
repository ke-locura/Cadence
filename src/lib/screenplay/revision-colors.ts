import { z } from 'zod';

/**
 * Standard screenplay revision-page colors, in their conventional sequence.
 * The stored value is a stable identifier; labels and swatches are presentation
 * metadata so color is never the only way a revision is identified.
 */
export const REVISION_COLORS = [
	'white',
	'blue',
	'pink',
	'yellow',
	'green',
	'goldenrod',
	'buff',
	'salmon',
	'cherry',
	'tan',
	'gray',
	'ivory'
] as const;

export const revisionColorSchema = z.enum(REVISION_COLORS);
export type RevisionColor = z.infer<typeof revisionColorSchema>;

export interface RevisionColorOption {
	value: RevisionColor;
	label: string;
	swatch: string;
}

export const REVISION_COLOR_OPTIONS = [
	{ value: 'white', label: 'White', swatch: '#f4f1e8' },
	{ value: 'blue', label: 'Blue', swatch: '#9dc9e2' },
	{ value: 'pink', label: 'Pink', swatch: '#e8a9bd' },
	{ value: 'yellow', label: 'Yellow', swatch: '#e5cf64' },
	{ value: 'green', label: 'Green', swatch: '#9fc58f' },
	{ value: 'goldenrod', label: 'Goldenrod', swatch: '#c9972d' },
	{ value: 'buff', label: 'Buff', swatch: '#d8c08e' },
	{ value: 'salmon', label: 'Salmon', swatch: '#df9279' },
	{ value: 'cherry', label: 'Cherry', swatch: '#c95768' },
	{ value: 'tan', label: 'Tan', swatch: '#b99972' },
	{ value: 'gray', label: 'Gray', swatch: '#a9adb5' },
	{ value: 'ivory', label: 'Ivory', swatch: '#e1d9bd' }
] as const satisfies readonly RevisionColorOption[];

export const NAMED_DRAFT_NAME_MAX_LENGTH = 80;

export const namedDraftNameSchema = z
	.string()
	.trim()
	.min(1, 'Name this draft before saving.')
	.max(
		NAMED_DRAFT_NAME_MAX_LENGTH,
		`Draft names must be ${NAMED_DRAFT_NAME_MAX_LENGTH} characters or fewer.`
	);

/** Parse a form or persistence value, treating an empty selection as no color. */
export function parseOptionalRevisionColor(value: unknown): RevisionColor | null {
	if (value === undefined || value === null || value === '') return null;
	return revisionColorSchema.parse(value);
}

export function getRevisionColorOption(color: RevisionColor): RevisionColorOption {
	const option = REVISION_COLOR_OPTIONS.find((candidate) => candidate.value === color);
	if (!option) throw new Error(`Unknown screenplay revision color: ${color}`);
	return option;
}
