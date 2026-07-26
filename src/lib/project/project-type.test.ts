import { describe, expect, it } from 'vitest';
import {
	PROJECT_TYPES,
	PROJECT_TYPE_META,
	overviewRouteFor,
	parseProjectType,
	projectSchema,
	workspaceRouteFor
} from './types';

/** A project row exactly as it was written before projectType existed. */
const legacyRow = {
	id: 'legacy-1',
	title: 'Ashes of Tomorrow',
	format: 'feature',
	status: 'draft',
	writingMode: 'bound',
	createdAt: '2026-07-18T09:40:00.000Z',
	updatedAt: '2026-07-18T09:40:00.000Z',
	lastOpenedAt: null,
	documentId: 'doc-1',
	pageCount: 118,
	estimatedRuntimeMinutes: 118
};

describe('projectType discriminator', () => {
	it('defaults legacy rows to screenplay so they still parse', () => {
		const parsed = projectSchema.parse(legacyRow);
		expect(parsed.projectType).toBe('screenplay');
		expect(parsed.description).toBe('');
	});

	it('preserves an explicit type', () => {
		const parsed = projectSchema.parse({ ...legacyRow, projectType: 'novel' });
		expect(parsed.projectType).toBe('novel');
	});

	it('rejects an unknown type rather than falling back', () => {
		expect(() => projectSchema.parse({ ...legacyRow, projectType: 'poem' })).toThrow();
	});

	it('supports exactly Screenplay and Novel', () => {
		expect(PROJECT_TYPES).toEqual(['screenplay', 'novel']);
	});

	/**
	 * `storybook` briefly appeared in the union during the Phase 0 audit and was
	 * never approved, never offered by any creation surface, and never written to
	 * a project row. It is pinned here so the type cannot drift back in unnoticed.
	 */
	it('does not offer storybook as a writing type', () => {
		expect(PROJECT_TYPES).not.toContain('storybook');
		expect(parseProjectType('storybook')).toBeNull();
	});

	/**
	 * The compatibility path for any row carrying a retired type: the parse fails
	 * so callers quarantine the row, and the untouched input is still readable.
	 */
	it('quarantines a retired type instead of rewriting the row', () => {
		const retiredRow = { ...legacyRow, projectType: 'storybook' };
		const parsed = projectSchema.safeParse(retiredRow);
		expect(parsed.success).toBe(false);
		expect(retiredRow.projectType).toBe('storybook');
	});

	it('keeps every declared type routable', () => {
		for (const type of PROJECT_TYPES) {
			expect(PROJECT_TYPE_META[type].workspaceSegment).toBeTruthy();
			expect(PROJECT_TYPE_META[type].label).toBeTruthy();
		}
	});
});

describe('parseProjectType', () => {
	it('accepts each supported type', () => {
		expect(parseProjectType('screenplay')).toBe('screenplay');
		expect(parseProjectType('novel')).toBe('novel');
	});

	it('returns null for anything else, so a bad link cannot pick a type', () => {
		expect(parseProjectType('poem')).toBeNull();
		expect(parseProjectType('')).toBeNull();
		expect(parseProjectType(null)).toBeNull();
		expect(parseProjectType(undefined)).toBeNull();
		expect(parseProjectType('SCREENPLAY')).toBeNull();
	});
});

describe('route helpers', () => {
	it('derives the workspace route from the project type alone', () => {
		expect(workspaceRouteFor({ id: 'abc', projectType: 'screenplay' })).toBe(
			'/project/abc/screenplay'
		);
		expect(workspaceRouteFor({ id: 'abc', projectType: 'novel' })).toBe('/project/abc/novel');
	});

	it('uses the singular project namespace for the overview', () => {
		expect(overviewRouteFor('abc')).toBe('/project/abc');
	});

	it('routes by id, so renaming cannot change a URL', () => {
		const before = workspaceRouteFor({ id: 'stable-id', projectType: 'novel' });
		const after = workspaceRouteFor({ id: 'stable-id', projectType: 'novel' });
		expect(before).toBe(after);
		expect(before).toContain('stable-id');
	});
});
