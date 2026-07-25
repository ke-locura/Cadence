import { describe, expect, it } from 'vitest';
import {
	getRevisionColorOption,
	namedDraftNameSchema,
	parseOptionalRevisionColor,
	REVISION_COLOR_OPTIONS,
	REVISION_COLORS,
	revisionColorSchema
} from './revision-colors';

describe('screenplay revision colors', () => {
	it('accepts every standard named color and exposes a text label', () => {
		expect(REVISION_COLOR_OPTIONS.map((option) => option.value)).toEqual(REVISION_COLORS);
		for (const option of REVISION_COLOR_OPTIONS) {
			expect(revisionColorSchema.parse(option.value)).toBe(option.value);
			expect(getRevisionColorOption(option.value)).toEqual(option);
			expect(option.label.length).toBeGreaterThan(0);
		}
	});

	it('rejects arbitrary colors instead of persisting unrecognized values', () => {
		expect(revisionColorSchema.safeParse('purple').success).toBe(false);
		expect(() => parseOptionalRevisionColor('#9274e8')).toThrow();
	});

	it('represents an omitted color as null', () => {
		expect(parseOptionalRevisionColor(undefined)).toBeNull();
		expect(parseOptionalRevisionColor(null)).toBeNull();
		expect(parseOptionalRevisionColor('')).toBeNull();
	});

	it('requires a trimmed, non-empty name for named drafts', () => {
		expect(namedDraftNameSchema.safeParse('   ').success).toBe(false);
		expect(namedDraftNameSchema.parse('  First table read  ')).toBe('First table read');
	});
});
