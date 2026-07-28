import { expect, test, type Download, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { stat } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { US_LETTER_LAYOUT } from '$lib/screenplay/pagination';

function expectNear(actual: number, expected: number, tolerance = 1.5): void {
	expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

async function expectNoSeriousAccessibilityViolations(page: Page, selector: string): Promise<void> {
	const results = await new AxeBuilder({ page }).include(selector).analyze();
	expect(
		results.violations
			.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')
			.map((violation) => ({
				id: violation.id,
				impact: violation.impact,
				nodes: violation.nodes.map((node) => node.target)
			}))
	).toEqual([]);
}

async function readDownload(download: Download): Promise<Buffer> {
	const stream = await download.createReadStream();
	if (!stream) return Buffer.alloc(0);
	const chunks: Buffer[] = [];
	for await (const chunk of stream) chunks.push(Buffer.from(chunk));
	return Buffer.concat(chunks);
}

test('keeps non-screenplay and test-only routes outside the production product', async ({
	page
}) => {
	for (const path of [
		'/novel',
		'/storybook',
		'/stage-play',
		'/general-writing',
		'/article',
		'/poetry',
		'/demo',
		'/demo/playwright'
	]) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(404);
	}
});

test('opens a project and lets the writer type a scene', async ({ page }) => {
	await page.goto('/projects/the-last-broadcast');

	const surface = page.locator('.screenplay-page');
	await expect(surface).toBeVisible();

	await surface.click();
	await page.keyboard.type('INT. WAREHOUSE - NIGHT');

	await expect(surface).toContainText('WAREHOUSE');

	// The status bar reflects live document statistics.
	await expect(page.locator('.statusbar')).toContainText('words');
});

test('completes the Midnight Run writer journey through persistence and PDF', async ({ page }) => {
	test.setTimeout(90_000);
	const browserErrors: string[] = [];
	const expectedTransitionChurn = /Transition was skipped|navigation aborted/iu;
	const hydrationWarnings: string[] = [];
	const failedRequests: string[] = [];
	page.on('pageerror', (error) => {
		if (!expectedTransitionChurn.test(error.message)) browserErrors.push(error.message);
	});
	page.on('console', (message) => {
		if (message.type() === 'error' && !expectedTransitionChurn.test(message.text())) {
			browserErrors.push(message.text());
		}
		if (message.type() === 'warning' && /hydration/iu.test(message.text())) {
			hydrationWarnings.push(message.text());
		}
	});
	page.on('requestfailed', (request) => {
		failedRequests.push(
			`${request.method()} ${request.url()}: ${request.failure()?.errorText ?? 'failed'}`
		);
	});
	await page.addInitScript(() => {
		const createObjectUrl = URL.createObjectURL.bind(URL);
		URL.createObjectURL = (blob: Blob): string => {
			sessionStorage.setItem('cadence:last-download-mime', blob.type);
			return createObjectUrl(blob);
		};
	});

	await page.goto('/projects');
	const newProject = page.getByRole('button', { name: 'New project' }).first();
	await expect(newProject).toBeEnabled({ timeout: 15_000 });
	await newProject.click();

	const dialog = page.getByRole('dialog', { name: 'New screenplay' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('radio')).toHaveCount(2);
	await expect(dialog.getByLabel('Bound Script')).toBeVisible();
	await expect(dialog.getByLabel('Scene Cards')).toBeVisible();
	await expect(dialog).not.toContainText(
		/Novel|Storybook|Stage Play|General Writing|Article|Poetry/i
	);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(newProject).toBeFocused();
	await newProject.click();

	await dialog.getByRole('textbox', { name: 'Title' }).fill('Midnight Run');
	await dialog.getByRole('textbox', { name: 'Author' }).fill('A. Writer');
	await dialog.getByLabel('Bound Script').check();
	await dialog.getByRole('button', { name: 'Create project' }).click();

	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/i);
	const projectUrl = page.url();
	const editor = page.locator('[contenteditable="true"]');
	await expect(editor).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue('Midnight Run');

	const elementToolbar = page.getByRole('group', { name: 'Screenplay elements' });
	const currentElement = page.locator('.toolbar__current');
	const initialElementLabel = await currentElement.innerText();
	await elementToolbar.getByRole('button', { name: 'Location' }).click();
	await expect(currentElement).toHaveText('Current: Location');
	await page.keyboard.press('Control+z');
	await expect(currentElement).toHaveText(initialElementLabel);
	await page.keyboard.press('Control+Shift+z');
	await expect(currentElement).toHaveText('Current: Location');
	await page.keyboard.insertText('INT. APARTMENT – NIGHT');
	await page.keyboard.press('Enter');
	await expect(page.locator('.toolbar__current')).toHaveText('Current: Action');

	await page.keyboard.insertText('Rain needles the windows as the lock turns.');
	await page.keyboard.press('Enter');
	const elementMenu = page.getByRole('listbox', { name: 'Screenplay element' });
	await expect(elementMenu).toBeVisible();
	await expect(editor).toHaveAttribute('aria-controls', 'screenplay-element-menu');
	await expect(editor).toHaveAttribute('aria-activedescendant', /screenplay-element-option-/);
	await expectNoSeriousAccessibilityViolations(page, '#screenplay-element-menu');
	const blockCountWithEmptyAction = await page.locator('.sp-block').count();
	await page.keyboard.press('Escape');
	await expect(elementMenu).toBeHidden();
	await expect(editor).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(elementMenu).toBeVisible();
	await expect(page.locator('.sp-block')).toHaveCount(blockCountWithEmptyAction);
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await expect(page.locator('.toolbar__current')).toHaveText('Current: Character');

	await page.keyboard.insertText('MAYA');
	await page.keyboard.press('Enter');
	await expect(page.locator('.toolbar__current')).toHaveText('Current: Dialogue');
	await page.keyboard.insertText('You came through the fire escape.');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');

	const characterMenu = page.getByRole('listbox', { name: 'Characters' });
	await expect(characterMenu).toBeVisible();
	await expect(editor).toHaveAttribute('aria-controls', 'screenplay-suggestion-menu');
	await expect(editor).toHaveAttribute('aria-activedescendant', /screenplay-suggestion-option-/);
	await expect(characterMenu.getByRole('option', { name: /MAYA/ })).toBeVisible();
	await expectNoSeriousAccessibilityViolations(page, '#screenplay-suggestion-menu');
	await page.keyboard.press('Enter');
	await expect(page.locator('.toolbar__current')).toHaveText('Current: Dialogue');
	await page.keyboard.insertText('I used the stairs this time.');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await elementMenu.getByRole('option', { name: /Character/ }).click();
	await page.keyboard.insertText('DANIEL');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await elementMenu.getByRole('option', { name: /Parenthetical/ }).click();
	await page.keyboard.insertText('quietly');
	await expect(page.locator('.sp-parenthetical').last()).toHaveText('(quietly)');
	await page.keyboard.press('Enter');
	await page.keyboard.insertText('Then we are already late.');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await elementMenu.getByRole('option', { name: /Transition/ }).click();
	await page.keyboard.insertText('CUT TO:');
	await page.keyboard.press('Enter');
	await expect(page.locator('.toolbar__current')).toHaveText('Current: Location');
	await page.keyboard.insertText('EXT. RIVER ROAD – CONTINUOUS');
	await page.keyboard.press('Enter');
	await page.keyboard.insertText('Maya runs into the violet night.');

	await expect(editor).toContainText('INT. APARTMENT – NIGHT');
	await expect(editor).toContainText('EXT. RIVER ROAD – CONTINUOUS');
	await expect(page.locator('.wstop__status')).toContainText('Unsaved changes');
	await expect(page.locator('.wstop__status')).toContainText('Saved', { timeout: 10_000 });
	await page.reload();
	await expect(editor).toContainText('You came through the fire escape.');
	await expect(editor).toContainText('Then we are already late.');
	await expect(editor).toContainText('Maya runs into the violet night.');

	await editor.click();
	await page.keyboard.press('Control+End');
	await page.keyboard.insertText(' Recovery marker');
	await expect(editor).toContainText('Recovery marker');
	await page.keyboard.press('Control+z');
	await expect(editor).not.toContainText('Recovery marker');
	await page.keyboard.press('Control+Shift+z');
	await expect(editor).toContainText('Recovery marker');

	const downloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export PDF' }).click();
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toBe('Midnight-Run.pdf');
	const path = await download.path();
	expect(path).not.toBeNull();
	if (!path) return;
	expect((await stat(path)).size).toBeGreaterThan(1000);
	const pdfBytes = await download.createReadStream().then(async (stream) => {
		if (!stream) return new Uint8Array();
		const chunks: Buffer[] = [];
		for await (const chunk of stream) chunks.push(Buffer.from(chunk));
		return Buffer.concat(chunks);
	});
	expect(Buffer.from(pdfBytes).subarray(0, 5).toString('ascii')).toBe('%PDF-');
	expect(await page.evaluate(() => sessionStorage.getItem('cadence:last-download-mime'))).toBe(
		'application/pdf'
	);
	const pdf = await PDFDocument.load(pdfBytes);
	expect(pdf.getPageCount()).toBeGreaterThan(0);

	await page.getByRole('button', { name: 'Back to projects' }).click();
	await expect(page).toHaveURL('/projects');
	await expect(page.getByText('Midnight Run', { exact: true }).first()).toBeVisible();
	await page.getByText('Midnight Run', { exact: true }).first().click();
	await expect(page).toHaveURL(projectUrl);
	await expect(editor).toContainText('Maya runs into the violet night.');
	await expect(editor).toContainText('Recovery marker');
	expect(browserErrors).toEqual([]);
	expect(hydrationWarnings).toEqual([]);
	expect(failedRequests).toEqual([]);
});

test('keeps Scene Cards as manual outlines through drafting, recovery, and screenplay export', async ({
	page
}) => {
	test.setTimeout(120_000);
	const title = 'Scene Card Round Trip';
	const slugline = 'EXT. RIVER ROAD - CONTINUOUS';
	const existingAction = 'A weather siren hums under the road.';
	const draftedAction = 'Maya runs into the violet night.';
	const editedDraft = `${draftedAction} She does not look back.`;
	const whatHappens = `${draftedAction}\n\nA red light begins to pulse.`;
	const takeaway = 'Maya hides her fear from everyone watching.';
	const continuityQuestion = 'Does the siren stop?';
	const browserErrors: string[] = [];
	const expectedTransitionChurn = /Transition was skipped|navigation aborted/iu;
	const failedRequests: string[] = [];
	page.on('pageerror', (error) => {
		if (!expectedTransitionChurn.test(error.message)) browserErrors.push(error.message);
	});
	page.on('console', (message) => {
		if (message.type() === 'error' && !expectedTransitionChurn.test(message.text())) {
			browserErrors.push(message.text());
		}
	});
	page.on('requestfailed', (request) => {
		if (request.failure()?.errorText === 'net::ERR_ABORTED') return;
		failedRequests.push(
			`${request.method()} ${request.url()}: ${request.failure()?.errorText ?? 'failed'}`
		);
	});

	await page.goto('/projects');
	await page.getByRole('button', { name: 'New project' }).first().click();

	const createDialog = page.getByRole('dialog', { name: 'New screenplay' });
	await expect(createDialog).toBeVisible();
	await expect(createDialog.getByRole('radio')).toHaveCount(2);
	await expect(createDialog.getByLabel('Bound Script')).toBeVisible();
	await expect(createDialog.getByLabel('Scene Cards')).toBeVisible();
	await expect(createDialog).not.toContainText(
		/Novel|Storybook|Stage Play|General Writing|Article|Poetry/i
	);
	await createDialog.getByRole('textbox', { name: 'Title' }).fill(title);
	await createDialog.getByRole('textbox', { name: 'Author' }).fill('A. Cards Writer');
	await createDialog.getByLabel('Scene Cards').check();
	await createDialog.getByRole('button', { name: 'Create project' }).click();

	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/i);
	const originalProjectUrl = page.url();
	const board = page.getByTestId('scene-card-board');
	await expect(board).toBeVisible();

	let sceneCard = page.locator('main.scene-card');
	await expect(sceneCard).toHaveAccessibleName(/Scene 1:/);
	await expect(board.getByRole('button', { name: 'Scenes' })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	await expect(sceneCard.getByRole('button', { name: 'Details' })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	await expect(board.locator('[contenteditable="true"]')).toHaveCount(0);
	await expect(board.getByRole('textbox', { name: /screenplay editor/i })).toHaveCount(0);
	await sceneCard.getByLabel('Scene heading').fill(slugline);
	await sceneCard.getByTestId('scene-what-happens').fill(whatHappens);
	await sceneCard.getByRole('button', { name: 'Details' }).click();
	const details = page.locator('#scene-card-details');
	await details.getByRole('textbox', { name: /^Key Takeaways/ }).fill(takeaway);
	await details.getByRole('textbox', { name: /^Notes/ }).fill(continuityQuestion);
	await details.getByRole('textbox', { name: /^Characters/ }).fill('MAYA');

	const finishScene = sceneCard.getByRole('button', { name: 'Finish scene' });
	await expect(finishScene).toBeVisible();
	await expect(sceneCard.getByRole('button', { name: 'Draft Scene' })).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: 'Draft Scene' })).toHaveCount(0);

	await sceneCard.getByRole('button', { name: 'Open Bound Script' }).click();
	const viewSwitch = page.getByRole('group', { name: 'View' });
	const boundEditor = page.getByRole('textbox', { name: 'Screenplay editor' });
	await expect(boundEditor).toBeVisible();
	const emptySceneAction = boundEditor.locator('.sp-action').last();
	await emptySceneAction.click();
	await page.keyboard.insertText(existingAction);
	await expect(boundEditor).toContainText(existingAction);

	await viewSwitch.getByRole('button', { name: 'Scene Cards' }).click();
	await expect(board).toBeVisible();
	sceneCard = page.locator('main.scene-card');
	await expect(sceneCard.getByTestId('scene-what-happens')).toHaveValue(whatHappens);
	await finishScene.click();
	const draftScene = sceneCard.getByRole('button', { name: 'Draft Scene' });
	await expect(draftScene).toBeVisible();
	await expect(page.getByRole('dialog', { name: 'Draft Scene' })).toHaveCount(0);

	await draftScene.click();
	let draftDialog = page.getByRole('dialog', { name: 'Draft Scene' });
	await expect(draftDialog).toBeVisible();
	await expect(draftDialog.getByRole('status')).toHaveText('Draft ready');
	await expect(draftDialog.locator('.draft-preview__slugline')).toHaveText(slugline);
	await expect(draftDialog.locator('.draft-preview__paper')).toContainText(draftedAction);
	await expect(draftDialog.locator('.draft-preview__paper')).not.toContainText(takeaway);
	await expect(draftDialog).toContainText(
		'This scene already has screenplay content. Inserting keeps that content and adds this draft after it.'
	);
	await expect(draftDialog).toContainText(continuityQuestion);
	await draftDialog
		.getByRole('button', { name: `Dismiss question: ${continuityQuestion}` })
		.click();
	await expect(draftDialog.getByText(continuityQuestion, { exact: true })).toHaveCount(0);
	await draftDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(draftDialog).toBeHidden();
	await expect(draftScene).toBeFocused();
	await expect(sceneCard.getByTestId('scene-what-happens')).toHaveValue(whatHappens);

	await sceneCard.getByRole('button', { name: 'Open Bound Script' }).click();
	await expect(boundEditor).toContainText(existingAction);
	await expect(boundEditor).not.toContainText(draftedAction);
	await viewSwitch.getByRole('button', { name: 'Scene Cards' }).click();

	await sceneCard.getByRole('button', { name: 'Draft Scene' }).click();
	draftDialog = page.getByRole('dialog', { name: 'Draft Scene' });
	await expect(draftDialog).toBeVisible();
	await draftDialog.getByRole('button', { name: 'Try Again' }).click();
	await expect(draftDialog.getByRole('status')).toHaveText('Draft ready');
	await expect(draftDialog.locator('.draft-preview__paper')).toContainText(draftedAction);
	await draftDialog.getByRole('button', { name: 'Insert Draft' }).click();
	await expect(draftDialog).toBeHidden();
	await expect(viewSwitch.getByRole('button', { name: 'Bound Script' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(boundEditor).toContainText(existingAction);
	await expect(boundEditor).toContainText(draftedAction);
	await expect(page.getByRole('status')).toContainText('Draft inserted. Snapshot saved.');

	await page.getByRole('button', { name: 'History' }).click();
	const recoveryGroup = page.locator('.history__group', {
		has: page.getByRole('heading', { name: 'Recovery snapshots' })
	});
	const recoveryItem = recoveryGroup.locator('.history__item').first();
	await expect(recoveryItem).toContainText('Recovery snapshot');
	await recoveryItem.getByRole('button', { name: 'Restore', exact: true }).click();
	await recoveryItem.getByRole('button', { name: 'Restore', exact: true }).click();
	await expect(page.getByRole('status')).toContainText('Named draft restored.');
	await page.getByRole('button', { name: 'Script', exact: true }).click();
	await expect(boundEditor).toContainText(existingAction);
	await expect(boundEditor).not.toContainText(draftedAction);

	await viewSwitch.getByRole('button', { name: 'Scene Cards' }).click();
	await page.locator('main.scene-card').getByRole('button', { name: 'Draft Scene' }).click();
	draftDialog = page.getByRole('dialog', { name: 'Draft Scene' });
	await expect(draftDialog.getByRole('status')).toHaveText('Draft ready');
	await draftDialog.getByRole('button', { name: 'Insert Draft' }).click();
	await expect(boundEditor).toContainText(existingAction);
	await expect(boundEditor).toContainText(draftedAction);

	await expect(boundEditor).toContainText('RIVER ROAD');
	await expect(boundEditor).toContainText('A red light begins to pulse.');
	const draftedBlock = boundEditor.locator('.sp-action').filter({
		hasText: draftedAction
	});
	await draftedBlock.click();
	await page.keyboard.press('End');
	await page.keyboard.insertText(' She does not look back.');
	await expect(boundEditor).toContainText(editedDraft);

	await viewSwitch.getByRole('button', { name: 'Scene Cards' }).click();
	await expect(board).toBeVisible();
	await expect(page.locator('main.scene-card')).toHaveAccessibleName(/Scene 1:.*RIVER ROAD/);
	await expect(board.locator('[contenteditable="true"]')).toHaveCount(0);
	await expect(page.locator('main.scene-card').getByTestId('scene-what-happens')).toHaveValue(
		whatHappens
	);
	await board.getByRole('button', { name: 'Scenes' }).click();
	const sceneOverview = page.locator('aside[aria-label="Scene navigator"]');
	await expect(sceneOverview).toBeVisible();
	await expect(page.locator('#scene-card-details')).toBeVisible();
	await page.getByRole('button', { name: 'Save now' }).click();
	await expect(board.locator('.cards__save')).toContainText('Saved', { timeout: 10_000 });

	await page.reload();
	await expect(board).toBeVisible();
	await expect(page.locator('main.scene-card')).toHaveAccessibleName(/Scene 1:.*RIVER ROAD/);
	await expect(sceneOverview).toBeVisible();
	await expect(page.locator('#scene-card-details')).toBeVisible();
	await expect(page.locator('main.scene-card').getByTestId('scene-what-happens')).toHaveValue(
		whatHappens
	);
	await expect(board.getByRole('textbox', { name: /screenplay editor/i })).toHaveCount(0);

	const collapseSceneOne = sceneOverview.getByRole('button', {
		name: 'Collapse completed Scene 1'
	});
	await expect(collapseSceneOne).toHaveAttribute('aria-expanded', 'true');
	await collapseSceneOne.click();
	const expandSceneOne = sceneOverview.getByRole('button', {
		name: 'Expand completed Scene 1'
	});
	await expect(expandSceneOne).toHaveAttribute('aria-expanded', 'false');
	await expandSceneOne.click();
	await expect(collapseSceneOne).toHaveAttribute('aria-expanded', 'true');

	await page.locator('main.scene-card').getByRole('button', { name: 'More scene actions' }).click();
	await page
		.locator('main.scene-card')
		.getByRole('menu', { name: 'Scene actions' })
		.getByRole('menuitem', { name: 'Duplicate card' })
		.click();
	await expect(page.locator('.cards__scene-list > li')).toHaveCount(2);
	await expect(sceneOverview.locator('.cards__scene-select').last()).toContainText('RIVER ROAD');
	await expect(page.locator('main.scene-card').getByTestId('scene-what-happens')).toHaveValue(
		whatHappens
	);
	await page.locator('main.scene-card').getByRole('button', { name: 'More scene actions' }).click();
	await page
		.locator('main.scene-card')
		.getByRole('menu', { name: 'Scene actions' })
		.getByRole('menuitem', { name: 'Delete scene' })
		.click();
	await page
		.locator('main.scene-card')
		.getByRole('menu', { name: 'Scene actions' })
		.getByRole('menuitem', { name: 'Confirm delete' })
		.click();
	await expect(page.locator('.cards__scene-list > li')).toHaveCount(1);
	await expect(board.getByRole('status')).toContainText('Scene deleted.');
	await board.getByRole('button', { name: 'Undo' }).click();
	await expect(page.locator('.cards__scene-list > li')).toHaveCount(2);
	await expect(sceneOverview.locator('.cards__scene-select').last()).toContainText('RIVER ROAD');

	const statusFilter = sceneOverview.getByLabel('Filter scenes by status');
	await statusFilter.selectOption('complete');
	await expect(page.locator('.cards__scene-list > li')).toHaveCount(2);
	await statusFilter.selectOption('');
	await expect(page.locator('.cards__scene-list > li')).toHaveCount(2);
	await expect(page.locator('main.scene-card')).toHaveAccessibleName(/Scene 1:.*RIVER ROAD/);
	await page.getByRole('button', { name: 'Save now' }).click();
	await expect(board.locator('.cards__save')).toContainText('Saved', { timeout: 10_000 });

	const cardsFileTrigger = page.getByRole('button', { name: 'More', exact: true });
	await cardsFileTrigger.click();
	let fileMenu = page.getByRole('menu', { name: 'More' });
	await expect(fileMenu.getByText('Open and Save', { exact: true })).toBeVisible();
	await expect(fileMenu.getByText('Interchange', { exact: true })).toBeVisible();
	await expect(fileMenu.getByText('Delivery', { exact: true })).toBeVisible();
	await expect(
		fileMenu.getByRole('menuitem', { name: 'Save Project File (.cadence)' })
	).toBeVisible();
	await expect(
		fileMenu.getByRole('menuitem', { name: 'Open Project File (.cadence)' })
	).toBeVisible();
	await expect(fileMenu.getByRole('menuitem', { name: 'Export Fountain' })).toBeVisible();
	await expect(fileMenu.getByRole('menuitem', { name: 'Import Fountain' })).toBeVisible();
	await expect(fileMenu.getByRole('menuitem', { name: 'Export Final Draft (.fdx)' })).toBeVisible();
	await expect(fileMenu.getByRole('menuitem', { name: 'Import Final Draft (.fdx)' })).toBeVisible();
	await expect(fileMenu.getByRole('menuitem', { name: 'Export PDF' })).toBeVisible();
	await expect(fileMenu.getByRole('menuitem', { name: 'Print Preview' })).toBeVisible();

	const cadenceDownloadPromise = page.waitForEvent('download');
	await fileMenu.getByRole('menuitem', { name: 'Save Project File (.cadence)' }).click();
	const cadenceDownload = await cadenceDownloadPromise;
	expect(cadenceDownload.suggestedFilename()).toBe('Scene_Card_Round_Trip.cadence');
	const cadenceBytes = await readDownload(cadenceDownload);
	expect(cadenceBytes.length).toBeGreaterThan(500);
	expect(cadenceBytes.subarray(0, 2).toString('ascii')).toBe('PK');

	await viewSwitch.getByRole('button', { name: 'Bound Script' }).click();
	await expect(boundEditor).toContainText(existingAction);
	await expect(boundEditor).toContainText(editedDraft);
	await expect(boundEditor.locator('.sp-action').filter({ hasText: draftedAction })).toHaveCount(1);

	const fileTrigger = page.getByRole('button', { name: 'File' });
	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	const fountainDownloadPromise = page.waitForEvent('download');
	await fileMenu.getByRole('menuitem', { name: 'Export Fountain' }).click();
	const fountainDownload = await fountainDownloadPromise;
	expect(fountainDownload.suggestedFilename()).toBe('Scene_Card_Round_Trip.fountain');
	const fountainBytes = await readDownload(fountainDownload);
	const fountainText = fountainBytes.toString('utf8');
	expect(fountainText).toContain(existingAction);
	expect(fountainText).toContain(editedDraft);
	expect(fountainText).not.toContain(takeaway);
	expect(fountainText).not.toContain(continuityQuestion);
	const fountainImportMarker = 'FOUNTAIN IMPORT ROUND TRIP MARKER';
	const fountainImportText = `${fountainText.trimEnd()}\n\nINT. IMPORT LAB - NIGHT\n\n${fountainImportMarker}\n`;

	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	const fountainChooserPromise = page.waitForEvent('filechooser');
	await fileMenu.getByRole('menuitem', { name: 'Import Fountain' }).click();
	const fountainChooser = await fountainChooserPromise;
	await fountainChooser.setFiles({
		name: 'Scene_Card_Round_Trip.fountain',
		mimeType: 'text/plain',
		buffer: Buffer.from(fountainImportText, 'utf8')
	});
	await expect(boundEditor).toContainText(fountainImportMarker, { timeout: 10_000 });

	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	const fountainReexportPromise = page.waitForEvent('download');
	await fileMenu.getByRole('menuitem', { name: 'Export Fountain' }).click();
	const fountainReexport = await fountainReexportPromise;
	const fountainReexportText = (await readDownload(fountainReexport)).toString('utf8');
	expect(fountainReexportText).toContain(fountainImportMarker);

	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	const fdxDownloadPromise = page.waitForEvent('download');
	await fileMenu.getByRole('menuitem', { name: 'Export Final Draft (.fdx)' }).click();
	const fdxDownload = await fdxDownloadPromise;
	expect(fdxDownload.suggestedFilename()).toBe('Scene_Card_Round_Trip.fdx');
	const fdxText = (await readDownload(fdxDownload)).toString('utf8');
	expect(fdxText).toContain('FinalDraft');
	expect(fdxText).toContain(fountainImportMarker);
	const fdxImportMarker = 'FDX IMPORT ROUND TRIP MARKER';
	const fdxImportText = fdxText.replace(
		'  </Content>',
		`    <Paragraph Type="Action"><Text>${fdxImportMarker}</Text></Paragraph>\n  </Content>`
	);
	expect(fdxImportText).not.toBe(fdxText);

	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	const fdxChooserPromise = page.waitForEvent('filechooser');
	await fileMenu.getByRole('menuitem', { name: 'Import Final Draft (.fdx)' }).click();
	const fdxChooser = await fdxChooserPromise;
	await fdxChooser.setFiles({
		name: 'Scene_Card_Round_Trip.fdx',
		mimeType: 'application/xml',
		buffer: Buffer.from(fdxImportText, 'utf8')
	});
	await expect(boundEditor).toContainText(fdxImportMarker, { timeout: 10_000 });
	await expect(boundEditor).toContainText(fountainImportMarker);

	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	const fdxReexportPromise = page.waitForEvent('download');
	await fileMenu.getByRole('menuitem', { name: 'Export Final Draft (.fdx)' }).click();
	const fdxReexport = await fdxReexportPromise;
	const fdxReexportText = (await readDownload(fdxReexport)).toString('utf8');
	expect(fdxReexportText).toContain(fountainImportMarker);
	expect(fdxReexportText).toContain(fdxImportMarker);

	await fileTrigger.click();
	fileMenu = page.getByRole('menu', { name: 'File' });
	await fileMenu.getByRole('menuitem', { name: /Delete Project/ }).click();
	const settings = page.getByRole('dialog', { name: 'Project settings' });
	await settings.getByRole('button', { name: 'Delete project' }).click();
	await settings.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page).toHaveURL('/projects');
	await expect(page.getByText(title, { exact: true })).toHaveCount(0);

	const fileChooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Open .cadence' }).click();
	const fileChooser = await fileChooserPromise;
	await fileChooser.setFiles({
		name: cadenceDownload.suggestedFilename(),
		mimeType: 'application/x-cadence-project',
		buffer: cadenceBytes
	});

	const importDialog = page.getByRole('dialog', { name: 'Open Cadence project' });
	await expect(importDialog).toBeVisible();
	await expect(importDialog.getByText(title, { exact: true })).toBeVisible();
	await expect(
		importDialog.locator('dt', { hasText: 'Scenes' }).locator('..').locator('dd')
	).toHaveText('2');
	await expect(
		importDialog.locator('dt', { hasText: 'Saved view' }).locator('..').locator('dd')
	).toHaveText('Scene Cards');
	await expect(importDialog.getByLabel(/Import as Copy/)).toBeChecked();
	await expect(importDialog.getByLabel(/Replace Existing/)).toBeDisabled();
	await importDialog.getByRole('button', { name: 'Import Copy' }).click();

	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/i);
	expect(page.url()).not.toBe(originalProjectUrl);
	await expect(board).toBeVisible();
	await expect(page.locator('main.scene-card')).toHaveAccessibleName(/Scene 1:.*RIVER ROAD/);
	await expect(board.locator('[contenteditable="true"]')).toHaveCount(0);
	await expect(page.locator('main.scene-card').getByTestId('scene-what-happens')).toHaveValue(
		whatHappens
	);
	await viewSwitch.getByRole('button', { name: 'Bound Script' }).click();
	await expect(boundEditor).toContainText(existingAction);
	await expect(boundEditor).toContainText(editedDraft);
	await expect(boundEditor).toContainText('A red light begins to pulse.');
	await boundEditor.click();
	await page.keyboard.press('Control+End');
	await page.keyboard.insertText(' Imported continuation.');
	await expect(boundEditor).toContainText('Imported continuation.');

	const pdfDownloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export PDF' }).click();
	const pdfDownload = await pdfDownloadPromise;
	expect(pdfDownload.suggestedFilename()).toBe('Scene-Card-Round-Trip.pdf');
	const pdfBytes = await readDownload(pdfDownload);
	expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
	expect(browserErrors).toEqual([]);
	expect(failedRequests).toEqual([]);
});

test('keeps the real File menu in the viewport and keyboard-exports Fountain', async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 480 });
	await page.goto('/projects/the-last-broadcast');
	await expect(page.locator('[contenteditable="true"]')).toBeVisible();

	const fileTrigger = page.getByRole('button', { name: 'File' });
	await fileTrigger.click();
	const fileMenu = page.getByRole('menu', { name: 'File' });
	await expect(fileMenu).toBeVisible();
	await expect(fileTrigger).toHaveAttribute('aria-expanded', 'true');
	await expect(fileMenu.getByRole('menuitem', { name: 'New Project' })).toBeFocused();
	const menuBox = await fileMenu.boundingBox();
	expect(menuBox).not.toBeNull();
	if (menuBox) {
		expect(menuBox.x).toBeGreaterThanOrEqual(0);
		expect(menuBox.y).toBeGreaterThanOrEqual(0);
		expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(900);
		expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(480);
	}
	await expectNoSeriousAccessibilityViolations(page, '#editor-file-menu');

	await page.keyboard.press('End');
	await expect(fileMenu.getByRole('menuitem', { name: /Delete Project/ })).toBeFocused();
	await page.keyboard.press('Home');
	await expect(fileMenu.getByRole('menuitem', { name: 'New Project' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(fileMenu).toBeHidden();
	await expect(fileTrigger).toBeFocused();

	await fileTrigger.click();
	const downloadPromise = page.waitForEvent('download');
	await fileMenu.getByRole('menuitem', { name: 'Export Fountain' }).click();
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toBe('The_Last_Broadcast.fountain');
	const contents = await download.createReadStream().then(async (stream) => {
		if (!stream) return '';
		const chunks: Buffer[] = [];
		for await (const chunk of stream) chunks.push(Buffer.from(chunk));
		return Buffer.concat(chunks).toString('utf8');
	});
	expect(contents).toContain('INT. LOCATION - NIGHT');
});

test('uses the same fixed character, parenthetical, and dialogue columns in editor and preview', async ({
	page
}) => {
	await page.goto('/projects/the-last-broadcast');
	const editor = page.locator('[contenteditable="true"]');
	await editor.click();
	await page.keyboard.press('Control+End');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Control+3');
	await page.keyboard.type('MARA');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Control+5');
	await page.keyboard.type('(quietly)');
	await page.keyboard.press('Enter');
	await page.keyboard.type('The columns stay put.');

	const screenplayPage = await page.locator('.screenplay-page').boundingBox();
	const character = await page.locator('.sp-character').last().boundingBox();
	const parenthetical = await page.locator('.sp-parenthetical').last().boundingBox();
	const dialogue = await page.locator('.sp-dialogue').last().boundingBox();
	expect(screenplayPage).not.toBeNull();
	expect(character).not.toBeNull();
	expect(parenthetical).not.toBeNull();
	expect(dialogue).not.toBeNull();
	if (!screenplayPage || !character || !parenthetical || !dialogue) return;

	const pxPerPoint = 4 / 3;
	for (const [box, type] of [
		[character, 'character'],
		[parenthetical, 'parenthetical'],
		[dialogue, 'dialogue']
	] as const) {
		const column = US_LETTER_LAYOUT.elements[type];
		expectNear(
			box.x - screenplayPage.x,
			(US_LETTER_LAYOUT.page.marginLeftPt + column.indentPt) * pxPerPoint
		);
		expectNear(box.width, column.widthPt * pxPerPoint);
	}

	await page.getByRole('button', { name: 'Preview' }).click();
	const preview = page.getByRole('dialog', { name: 'Print preview' });
	await preview.getByRole('button', { name: 'Next page' }).click();
	await preview.locator('.preview__motion').evaluate(async (element) => {
		await Promise.all(element.getAnimations().map((animation) => animation.finished));
	});
	const previewPage = await preview.getByRole('article', { name: 'Preview page 2' }).boundingBox();
	const previewCharacter = await preview.getByText('MARA', { exact: true }).boundingBox();
	const previewParenthetical = await preview.getByText('(quietly)', { exact: true }).boundingBox();
	const previewDialogue = await preview.getByText(/The columns stay put/).boundingBox();
	expect(previewPage).not.toBeNull();
	if (!previewPage || !previewCharacter || !previewParenthetical || !previewDialogue) return;
	const previewZoom = 0.85;
	for (const [box, type] of [
		[previewCharacter, 'character'],
		[previewParenthetical, 'parenthetical'],
		[previewDialogue, 'dialogue']
	] as const) {
		const column = US_LETTER_LAYOUT.elements[type];
		expectNear(
			box.x - previewPage.x,
			(US_LETTER_LAYOUT.page.marginLeftPt + column.indentPt) * previewZoom,
			2
		);
		expectNear(box.width, column.widthPt * previewZoom, 2);
	}
});

test('keeps preview navigation functional with reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/projects/the-last-broadcast');
	await page.getByRole('button', { name: 'Preview' }).click();
	const preview = page.getByRole('dialog', { name: 'Print preview' });
	await expect(preview).toBeVisible();
	await expect(preview.getByRole('article', { name: 'Preview page 1' })).toBeVisible();
	await preview.getByRole('button', { name: 'Next page' }).click();
	await expect(preview.getByRole('article', { name: 'Preview page 2' })).toBeVisible();
	const duration = await preview.locator('.preview__motion').evaluate((element) => {
		return getComputedStyle(element).animationDuration;
	});
	expect(Number.parseFloat(duration)).toBeLessThanOrEqual(0.001);
});
