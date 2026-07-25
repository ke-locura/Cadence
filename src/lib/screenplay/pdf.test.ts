import { describe, expect, it } from 'vitest';
import { createAction, createScriptDocument, createTitlePageField } from './factories';
import { hasExportableScreenplayContent, sanitizePdfFileName } from './pdf';

describe('PDF export guards', () => {
	it('sanitizes names and never doubles the extension', () => {
		expect(sanitizePdfFileName('Midnight Run')).toBe('Midnight-Run.pdf');
		expect(sanitizePdfFileName('Midnight Run.pdf')).toBe('Midnight-Run.pdf');
		expect(sanitizePdfFileName('<>:')).toBe('Screenplay.pdf');
	});

	it('rejects documents without visible screenplay content', () => {
		expect(hasExportableScreenplayContent(createScriptDocument({ elements: [] }))).toBe(false);
		expect(
			hasExportableScreenplayContent(
				createScriptDocument({
					elements: [createTitlePageField({ text: 'Title only' })]
				})
			)
		).toBe(false);
		expect(
			hasExportableScreenplayContent(
				createScriptDocument({ elements: [createAction({ text: 'A door opens.' })] })
			)
		).toBe(true);
	});
});
