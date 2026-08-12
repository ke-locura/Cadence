import { describe, expect, it } from 'vitest';
import { load } from './+page';
import { PROJECT_TEMPLATES } from '$lib/data/project-templates';

/**
 * The middle of the preset chain.
 *
 * Home names a template, the route helper puts it in the URL, and this is where
 * it is read back. If this step silently dropped the format, every preset would
 * create a blank screenplay again and nothing would say so.
 */

function loadWith(search: string) {
	return load({ url: new URL(`http://localhost/projects/new${search}`) } as Parameters<
		typeof load
	>[0]);
}

describe('reading the chosen template out of the URL', () => {
	it('accepts every template Home offers', () => {
		for (const template of PROJECT_TEMPLATES) {
			const result = loadWith(`?type=screenplay&format=${template.format}`);
			expect(result, template.name).toEqual({ format: template.format });
		}
	});

	/** A malformed link should still let the writer start writing. */
	it('falls back to a blank screenplay rather than failing', () => {
		expect(loadWith('?type=screenplay&format=tv_drama')).toEqual({ format: 'blank' });
		expect(loadWith('?type=screenplay&format=')).toEqual({ format: 'blank' });
		expect(loadWith('?type=screenplay')).toEqual({ format: 'blank' });
	});

	it('does not accept an arbitrary string as a format', () => {
		expect(loadWith('?format=../../etc/passwd')).toEqual({ format: 'blank' });
	});
});
