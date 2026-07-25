import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const writingUiFiles = [
	'src/lib/components/editor/SceneCardBoard.svelte',
	'src/lib/components/editor/DraftScenePreviewDialog.svelte'
];

async function source(file: string): Promise<string> {
	return readFile(file, 'utf8');
}

describe('Draft Scene writing interface contract', () => {
	it('keeps Scene Cards outline-only and exposes the manual action', async () => {
		const cardBoard = await source(writingUiFiles[0]);

		expect(cardBoard).toContain('What Happens');
		expect(cardBoard).toContain('Draft Scene');
		expect(cardBoard).not.toContain('ScreenplayEditor');
		expect(cardBoard).not.toContain('continueScene');
		expect(cardBoard).not.toContain('splitSceneAtElement');
	});

	it('contains no assistant branding, chatbot labels, or sparkle iconography', async () => {
		const writingUi = (await Promise.all(writingUiFiles.map(source))).join('\n');

		expect(writingUi).not.toMatch(/\bAI\b/iu);
		expect(writingUi).not.toMatch(/\b(?:chatbot|assistant|prompt|provider)\b/iu);
		expect(writingUi).not.toMatch(/\b(?:Sparkles|Wand|Bot|MessageCircle)\b/u);
	});

	it('keeps processing transparency in Settings rather than the writing surface', async () => {
		const writingUi = (await Promise.all(writingUiFiles.map(source))).join('\n');
		const settings = await source('src/lib/components/project/ProjectSettingsDialog.svelte');

		expect(writingUi).not.toMatch(/generative processing/iu);
		expect(settings).toContain('local generative processing');
		expect(settings).toMatch(/not sent to a remote\s+service/iu);
		expect(settings).toContain('Approved for Draft Scene');
	});
});
