import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, type PDFPage } from 'pdf-lib';
import { buildCadenceArchive } from '$lib/cadence-file/archive';
import type { CadenceArchiveBundleInput } from '$lib/cadence-file/schemas';
import {
	createScriptDocument,
	paginateDocument,
	parseFountain,
	reindexPositions,
	US_LETTER_LAYOUT,
	type ScreenplayElement,
	type ScriptDocument
} from '$lib/screenplay';
import { importFdxDocument } from '$lib/screenplay/fdx';
import {
	PERFORMANCE_FIXTURE_SCENE_COUNT,
	performanceScreenplayFixture
} from '$lib/screenplay/performance-fixture';

const PROJECT_ID = 'cadence-history-stress-project';
const DOCUMENT_ID = 'cadence-history-stress-document';
const TITLE = 'Cadence History Stress';
const AUTHOR = 'Cadence Stress Writer';
const TIMESTAMP = '2026-07-24T10:00:00.000Z';
const BASELINE_DRAFT = 'Imported baseline';
const INTERMEDIATE_DRAFT = 'Continuity pass';
const FINAL_DRAFT = 'Production pass';
const FINAL_SAFETY_COPY = `Before restore: ${BASELINE_DRAFT}`;
const ALPHA_MARKER =
	'The relay ledger confirms every scene survived the first continuity revision.';
const BETA_SUFFIX =
	' The final production revision preserves the complete screenplay without loss.';

const PDF_OUTPUT = resolve('output', 'pdf', 'cadence-history-stress.pdf');
const FOUNTAIN_OUTPUT = resolve('output', 'screenplay', 'cadence-history-stress.fountain');
const FDX_OUTPUT = resolve('output', 'screenplay', 'cadence-history-stress.fdx');

function createStressDocument(): ScriptDocument {
	const elements = performanceScreenplayFixture.elements.map((source): ScreenplayElement => {
		if (source.type === 'title_page_field' && source.metadata.field === 'title') {
			return { ...source, text: TITLE };
		}
		if (source.type === 'title_page_field' && source.metadata.field === 'author') {
			return { ...source, text: AUTHOR };
		}
		return source;
	});

	return createScriptDocument({
		...performanceScreenplayFixture,
		id: DOCUMENT_ID,
		projectId: PROJECT_ID,
		title: TITLE,
		revision: 1,
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		metadata: {
			...performanceScreenplayFixture.metadata,
			author: AUTHOR
		},
		elements: reindexPositions(elements)
	});
}

const STRESS_DOCUMENT = createStressDocument();
const SCENE_HEADINGS = STRESS_DOCUMENT.elements.filter(
	(element) => element.type === 'scene_heading'
);
const FIRST_SCENE_HEADING = SCENE_HEADINGS[0]?.text ?? '';
const LAST_SCENE_HEADING = SCENE_HEADINGS.at(-1)?.text ?? '';
const REVISION_SOURCE_ACTION = STRESS_DOCUMENT.elements
	.filter((element) => element.type === 'action')
	.at(-1);

function createStressArchive(): Uint8Array {
	const characters = new Map<
		string,
		{
			id: string;
			canonicalName: string;
			firstAppearanceSceneId: string | null;
		}
	>();
	for (const element of STRESS_DOCUMENT.elements) {
		if (element.type !== 'character' || !element.characterId) continue;
		if (!characters.has(element.characterId)) {
			characters.set(element.characterId, {
				id: element.characterId,
				canonicalName: element.metadata.name,
				firstAppearanceSceneId: element.sceneId
			});
		}
	}

	const firstHeading = SCENE_HEADINGS[0];
	const bundle: CadenceArchiveBundleInput = {
		manifest: {
			format: 'cadence-project',
			formatVersion: 1,
			applicationVersion: '0.0.1',
			projectId: PROJECT_ID,
			projectType: 'screenplay',
			projectFormat: 'feature',
			projectStatus: 'in-revision',
			title: TITLE,
			author: AUTHOR,
			createdAt: TIMESTAMP,
			updatedAt: TIMESTAMP,
			exportedAt: TIMESTAMP,
			assets: []
		},
		screenplay: { ...STRESS_DOCUMENT, schemaVersion: 1 as const },
		entities: {
			schemaVersion: 1,
			projectNote: null,
			comments: [],
			characters: [...characters.values()].map((character) => ({
				...character,
				aliases: [],
				description: null,
				age: null,
				personalityNotes: null,
				relationships: [],
				createdAt: TIMESTAMP,
				updatedAt: TIMESTAMP
			})),
			locations: []
		},
		workspace: {
			schemaVersion: 1,
			writingMode: 'bound',
			activeSceneId: firstHeading?.sceneId ?? firstHeading?.id ?? null,
			activeElementId: firstHeading?.id ?? null,
			cursor: firstHeading ? { elementId: firstHeading.id, offset: 0 } : null,
			zoom: 1,
			inspectorOpen: false,
			activeInspector: 'outline',
			sidebarCollapsed: false,
			cardSegments: [],
			cardStatusFilter: null,
			cardDetailsOpen: false,
			cardNavigatorOpen: false,
			boundScrollTop: 0,
			cardScrollTop: 0,
			collapsedSceneIds: []
		},
		history: {
			schemaVersion: 1,
			snapshots: [],
			writingSessions: []
		}
	};
	return buildCadenceArchive(bundle);
}

function historyGroup(page: Page, heading: string): Locator {
	return page.locator('.history__group', {
		has: page.getByRole('heading', { name: heading, exact: true })
	});
}

function exactTextPattern(value: string): RegExp {
	return new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'u');
}

function namedDraftItem(page: Page, label: string): Locator {
	const title = historyGroup(page, 'Named drafts')
		.locator('.history__title')
		.filter({ hasText: exactTextPattern(label) });
	return title.locator('xpath=ancestor::li[1]');
}

async function openHistory(page: Page): Promise<void> {
	const group = historyGroup(page, 'Named drafts');
	if (!(await group.isVisible().catch(() => false))) {
		await page.getByRole('button', { name: 'History', exact: true }).first().click();
	}
	await expect(group).toBeVisible();
}

async function openScript(page: Page): Promise<Locator> {
	const editor = page.getByRole('textbox', { name: 'Screenplay editor' });
	if (!(await editor.isVisible().catch(() => false))) {
		await page.getByRole('button', { name: 'Script', exact: true }).first().click();
	}
	await expect(editor).toBeVisible();
	return editor;
}

async function saveNamedDraft(
	page: Page,
	label: string,
	color: 'blue' | 'pink' | 'yellow'
): Promise<void> {
	await openHistory(page);
	const form = page.locator('.history__create');
	await form.getByLabel('Draft name').fill(label);
	await form.getByLabel(/Revision color/).selectOption(color);
	await form.getByRole('button', { name: 'Save named draft' }).click();
	const item = namedDraftItem(page, label);
	await expect(item).toBeVisible({ timeout: 30_000 });
	await expect(item).toContainText(`${color[0].toUpperCase()}${color.slice(1)} revision`);
}

async function restoreNamedDraft(page: Page, label: string): Promise<void> {
	await openHistory(page);
	const item = namedDraftItem(page, label);
	await expect(item).toBeVisible();
	await item.getByRole('button', { name: 'Restore', exact: true }).click();
	await item.getByRole('button', { name: 'Restore', exact: true }).click();
	await expect(page.getByRole('status')).toContainText('Named draft restored.', {
		timeout: 30_000
	});
}

async function expectCompleteScreenplay(page: Page): Promise<Locator> {
	const editor = await openScript(page);
	await expect(editor.locator('.sp-scene_heading')).toHaveCount(PERFORMANCE_FIXTURE_SCENE_COUNT, {
		timeout: 60_000
	});
	await expect(editor).toContainText(FIRST_SCENE_HEADING);
	await expect(editor).toContainText(LAST_SCENE_HEADING);
	return editor;
}

async function expectHistory(
	page: Page,
	expectedLabels: readonly string[],
	expectedRecoveryMinimum: number
): Promise<void> {
	await openHistory(page);
	for (const label of expectedLabels) {
		await expect(namedDraftItem(page, label)).toBeVisible();
	}
	await expect
		.poll(() => historyGroup(page, 'Recovery snapshots').locator('.history__item').count())
		.toBeGreaterThanOrEqual(expectedRecoveryMinimum);
}

async function exportFromFileMenu(page: Page, itemName: string | RegExp): Promise<Download> {
	await page.getByRole('button', { name: 'File', exact: true }).click();
	const menu = page.getByRole('menu', { name: 'File' });
	await expect(menu).toBeVisible();
	const downloadPromise = page.waitForEvent('download');
	await menu.getByRole('menuitem', { name: itemName }).click();
	return downloadPromise;
}

function decodedPageContents(page: PDFPage): string {
	const contents = page.node.Contents();
	if (!contents) return '';
	const streams =
		contents instanceof PDFArray
			? Array.from({ length: contents.size() }, (_, index) => contents.lookup(index, PDFRawStream))
			: contents instanceof PDFRawStream
				? [contents]
				: [];
	return streams
		.map((stream) => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
		.join('\n');
}

function textDrawCount(page: PDFPage): number {
	return decodedPageContents(page).match(/\sTj\b/gu)?.length ?? 0;
}

function finalExpectedDocument(): ScriptDocument {
	return createScriptDocument({
		...STRESS_DOCUMENT,
		revision: STRESS_DOCUMENT.revision + 1,
		elements: STRESS_DOCUMENT.elements.map((element) =>
			element.id === REVISION_SOURCE_ACTION?.id
				? { ...element, text: `${element.text} ${ALPHA_MARKER}${BETA_SUFFIX}` }
				: element
		)
	});
}

test('persists and restores revision history through a real 70-plus-page project', async ({
	page
}, testInfo) => {
	// The real Unicode PDF embeds a multi-megabyte font after several full
	// 927-element editor remounts. Keep one bounded budget for the complete
	// restart/restore/export journey rather than mocking or splitting it.
	test.setTimeout(900_000);
	await Promise.all([
		mkdir(resolve('output', 'pdf'), { recursive: true }),
		mkdir(resolve('output', 'screenplay'), { recursive: true })
	]);

	const browserErrors: string[] = [];
	const expectedTransitionChurn = /Transition was skipped|navigation aborted/iu;
	const watchPage = (target: Page): void => {
		target.on('pageerror', (error) => {
			if (!expectedTransitionChurn.test(error.message)) browserErrors.push(error.message);
		});
		target.on('console', (message) => {
			if (
				message.type() === 'error' &&
				!expectedTransitionChurn.test(message.text()) &&
				/DataCloneError|snapshot-save|autosave|IndexedDB/iu.test(message.text())
			) {
				browserErrors.push(message.text());
			}
		});
	};
	watchPage(page);

	const archive = createStressArchive();
	await page.goto('/projects');
	const fileChooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Open .cadence' }).click();
	const fileChooser = await fileChooserPromise;
	await fileChooser.setFiles({
		name: 'cadence-history-stress.cadence',
		mimeType: 'application/x-cadence-project',
		buffer: Buffer.from(archive)
	});

	const importDialog = page.getByRole('dialog', { name: 'Open Cadence project' });
	await expect(importDialog).toBeVisible();
	await expect(importDialog.getByText(TITLE, { exact: true })).toBeVisible();
	await expect(
		importDialog.locator('dt', { hasText: 'Scenes' }).locator('..').locator('dd')
	).toHaveText(String(PERFORMANCE_FIXTURE_SCENE_COUNT));
	await importDialog.getByRole('button', { name: 'Import Copy' }).click();
	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/iu, { timeout: 60_000 });
	const projectUrl = page.url();

	await expectCompleteScreenplay(page);
	await saveNamedDraft(page, BASELINE_DRAFT, 'blue');

	let editor = await openScript(page);
	const revisionBlock = editor.locator('.sp-action').last();
	const revisionBox = await revisionBlock.boundingBox();
	expect(revisionBox).not.toBeNull();
	if (!revisionBox) throw new Error('The revision action could not be positioned.');
	await revisionBlock.click({
		position: {
			x: Math.max(2, revisionBox.width - 6),
			y: Math.max(2, revisionBox.height - 6)
		}
	});
	await page.keyboard.press('End');
	await page.keyboard.type(` ${ALPHA_MARKER}`, { delay: 1 });
	await expect(revisionBlock).toContainText(ALPHA_MARKER);
	await expect(page.locator('.wstop__status')).toContainText('Saved', { timeout: 30_000 });
	await saveNamedDraft(page, INTERMEDIATE_DRAFT, 'pink');
	await expect
		.poll(() => historyGroup(page, 'Recovery snapshots').locator('.history__item').count())
		.toBeGreaterThanOrEqual(1);

	await openScript(page);
	const expandedRevisionBox = await revisionBlock.boundingBox();
	expect(expandedRevisionBox).not.toBeNull();
	if (!expandedRevisionBox) throw new Error('The revised action could not be positioned.');
	await revisionBlock.click({
		position: {
			x: Math.max(2, expandedRevisionBox.width - 6),
			y: Math.max(2, expandedRevisionBox.height - 6)
		}
	});
	await page.keyboard.press('End');
	await page.keyboard.type(BETA_SUFFIX, { delay: 1 });
	await expect(revisionBlock).toContainText(`${ALPHA_MARKER}${BETA_SUFFIX}`);
	await expect(page.locator('.wstop__status')).toContainText('Saved', { timeout: 30_000 });
	await saveNamedDraft(page, FINAL_DRAFT, 'yellow');
	await expectHistory(page, [BASELINE_DRAFT, INTERMEDIATE_DRAFT, FINAL_DRAFT], 2);

	await page.reload();
	await expectHistory(page, [BASELINE_DRAFT, INTERMEDIATE_DRAFT, FINAL_DRAFT], 2);
	await expectCompleteScreenplay(page);

	const context = page.context();
	const restartedPage = await context.newPage();
	watchPage(restartedPage);
	await page.close();
	page = restartedPage;
	await page.goto(projectUrl);
	await expectHistory(page, [BASELINE_DRAFT, INTERMEDIATE_DRAFT, FINAL_DRAFT], 2);
	await expectCompleteScreenplay(page);

	await page.getByRole('button', { name: 'Back to projects' }).first().click();
	await expect(page).toHaveURL('/projects');
	await page.getByText(TITLE, { exact: true }).first().click();
	await expect(page).toHaveURL(projectUrl);
	await expectHistory(page, [BASELINE_DRAFT, INTERMEDIATE_DRAFT, FINAL_DRAFT], 2);

	await restoreNamedDraft(page, BASELINE_DRAFT);
	editor = await expectCompleteScreenplay(page);
	await expect(editor).not.toContainText(ALPHA_MARKER);
	await expect(editor).not.toContainText(BETA_SUFFIX.trim());

	await restoreNamedDraft(page, INTERMEDIATE_DRAFT);
	editor = await expectCompleteScreenplay(page);
	await expect(editor).toContainText(ALPHA_MARKER);
	await expect(editor).not.toContainText(BETA_SUFFIX.trim());

	await restoreNamedDraft(page, FINAL_SAFETY_COPY);
	editor = await expectCompleteScreenplay(page);
	await expect(editor).toContainText(ALPHA_MARKER);
	await expect(editor).toContainText(BETA_SUFFIX.trim());
	await expectHistory(
		page,
		[BASELINE_DRAFT, INTERMEDIATE_DRAFT, FINAL_DRAFT, FINAL_SAFETY_COPY],
		2
	);

	await openScript(page);
	const pdfDownload = await exportFromFileMenu(page, 'Export PDF');
	await pdfDownload.saveAs(PDF_OUTPUT);
	const fountainDownload = await exportFromFileMenu(page, 'Export Fountain');
	await fountainDownload.saveAs(FOUNTAIN_OUTPUT);
	const fdxDownload = await exportFromFileMenu(page, 'Export Final Draft (.fdx)');
	await fdxDownload.saveAs(FDX_OUTPUT);

	const expectedDocument = finalExpectedDocument();
	const expectedPagination = paginateDocument(expectedDocument, US_LETTER_LAYOUT, {
		includeProductionNotes: false,
		includeGeneratedTitlePage: true
	});
	expect(expectedPagination.pageCount).toBeGreaterThanOrEqual(70);
	for (const heading of SCENE_HEADINGS) {
		expect(
			expectedPagination.pages.some((pdfPage) =>
				pdfPage.fragments.some((fragment) => fragment.sourceElementId === heading.id)
			),
			`pagination placement for ${heading.text}`
		).toBe(true);
	}

	const pdfBytes = await readFile(PDF_OUTPUT);
	expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
	const pdf = await PDFDocument.load(pdfBytes);
	expect(pdf.getPageCount()).toBe(expectedPagination.pageCount);
	expect(pdf.getPageCount()).toBeGreaterThanOrEqual(70);
	let scriptPageNumber = 0;
	for (let pageIndex = 0; pageIndex < expectedPagination.pages.length; pageIndex += 1) {
		const expectedPage = expectedPagination.pages[pageIndex];
		const actualPage = pdf.getPage(pageIndex);
		if (expectedPage.kind === 'script') scriptPageNumber += 1;
		const sourceLineDraws = expectedPage.fragments.reduce(
			(total, fragment) => total + fragment.lines.length,
			0
		);
		const sceneNumberDraws =
			expectedPage.fragments.filter((fragment) => fragment.sceneNumber).length * 2;
		const pageNumberDraws = expectedPage.kind === 'script' && scriptPageNumber > 1 ? 1 : 0;
		expect(textDrawCount(actualPage), `draw operations on PDF page ${pageIndex + 1}`).toBe(
			sourceLineDraws + sceneNumberDraws + pageNumberDraws
		);
		expect(actualPage.getWidth()).toBe(US_LETTER_LAYOUT.page.widthPt);
		expect(actualPage.getHeight()).toBe(US_LETTER_LAYOUT.page.heightPt);
	}

	const fountainText = await readFile(FOUNTAIN_OUTPUT, 'utf8');
	const fountainDocument = parseFountain(fountainText, {
		id: 'fountain-verification-document',
		projectId: 'fountain-verification-project',
		title: TITLE
	});
	const fountainHeadings = fountainDocument.elements.filter(
		(element) => element.type === 'scene_heading'
	);
	expect(fountainHeadings.map((heading) => heading.text)).toEqual(
		SCENE_HEADINGS.map((heading) => heading.text)
	);
	expect(fountainText).toContain(ALPHA_MARKER);
	expect(fountainText).toContain(BETA_SUFFIX.trim());
	for (const type of [
		'scene_heading',
		'action',
		'character',
		'dialogue',
		'parenthetical',
		'transition',
		'shot',
		'note',
		'act_break',
		'page_break'
	] as const) {
		expect(
			fountainDocument.elements.some((element) => element.type === type),
			type
		).toBe(true);
	}

	const fdxText = await readFile(FDX_OUTPUT, 'utf8');
	const fdxResult = importFdxDocument(fdxText, {
		id: 'fdx-verification-document',
		projectId: 'fdx-verification-project',
		title: TITLE
	});
	expect(fdxResult.ok).toBe(true);
	if (!fdxResult.ok) throw new Error(fdxResult.error);
	const fdxHeadings = fdxResult.document.elements.filter(
		(element) => element.type === 'scene_heading'
	);
	expect(fdxHeadings.map((heading) => heading.text)).toEqual(
		SCENE_HEADINGS.map((heading) => heading.text)
	);
	expect(fdxText).toContain(ALPHA_MARKER);
	expect(fdxText).toContain(BETA_SUFFIX.trim());
	for (const type of [
		'scene_heading',
		'action',
		'character',
		'dialogue',
		'parenthetical',
		'transition',
		'shot'
	] as const) {
		expect(
			fdxResult.document.elements.some((element) => element.type === type),
			type
		).toBe(true);
	}

	expect(browserErrors).toEqual([]);
	await testInfo.attach('history-stress-summary', {
		body: Buffer.from(
			JSON.stringify(
				{
					scenes: SCENE_HEADINGS.length,
					pages: pdf.getPageCount(),
					namedDrafts: 3,
					pdf: PDF_OUTPUT,
					fountain: FOUNTAIN_OUTPUT,
					fdx: FDX_OUTPUT
				},
				null,
				2
			)
		),
		contentType: 'application/json'
	});
});
