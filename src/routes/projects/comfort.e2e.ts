import { expect, test, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SEEDED_PROJECT_PATH = '/projects/the-last-broadcast';
const SEEDED_PROJECT_TITLE = 'The Last Broadcast';

async function openSeededProject(page: Page): Promise<void> {
	await page.goto(SEEDED_PROJECT_PATH);
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		SEEDED_PROJECT_TITLE
	);
}

async function openSceneCards(page: Page): Promise<Locator> {
	await openSeededProject(page);
	await page
		.getByRole('group', { name: 'View' })
		.getByRole('button', { name: 'Scene Cards' })
		.click();
	const board = page.getByTestId('scene-card-board');
	await expect(board).toBeVisible();
	return board;
}

async function expectNoSeriousAccessibilityViolations(page: Page, selector: string): Promise<void> {
	const results = await new AxeBuilder({ page }).include(selector).analyze();
	expect(
		results.violations
			.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')
			.map((violation) => ({
				id: violation.id,
				impact: violation.impact,
				nodes: violation.nodes.map((node) => ({
					target: node.target,
					failureSummary: node.failureSummary
				}))
			}))
	).toEqual([]);
}

test('brands every surface with the Cadence mark and the Geist wordmark', async ({ page }) => {
	await page.goto('/projects');

	const wordmark = page.locator('.wordmark').first();
	await expect(wordmark).toBeVisible();
	await expect(wordmark).toHaveText('Cadence');

	// The lockup is the shipped logo followed by the name. One mark, and only the
	// one: no second emblem, badge or invented glyph anywhere else on the page.
	await expect(page.locator('.cadence-logo, .brand-mark, [aria-label*="signal" i]')).toHaveCount(0);
	const mark = wordmark.locator('img');
	await expect(mark).toHaveCount(1);
	await expect(mark).toHaveAttribute('src', /logo.*\.png/);
	// Decorative: the lockup already carries the name for assistive technology,
	// so the image must not announce itself a second time.
	await expect(mark).toHaveAttribute('alt', '');

	// The name is really Geist, not a fallback: a missing webfont silently lands
	// on the system stack and still looks plausible in a screenshot.
	expect(await wordmark.evaluate((node) => getComputedStyle(node).fontFamily)).toContain('Geist');
	expect(await page.evaluate(() => document.fonts.check('620 18px "Geist Variable"'))).toBe(true);

	await openSeededProject(page);
	const workspaceWordmark = page.locator('.wsnav .wordmark');
	await expect(workspaceWordmark).toBeVisible();
	await expect(workspaceWordmark).toHaveText('Cadence');
	await expect(workspaceWordmark.locator('img')).toHaveCount(1);
});

test('keeps Scene Cards quiet by default and exposes scene actions from the keyboard', async ({
	page
}) => {
	const board = await openSceneCards(page);
	const card = page.locator('main.scene-card');
	const scenes = board.getByRole('button', { name: 'Scenes' });
	const details = card.getByRole('button', { name: 'Details' });
	const more = card.getByRole('button', { name: 'More scene actions' });
	const finish = card.getByRole('button', { name: 'Finish scene' });

	await expect(scenes).toHaveAttribute('aria-expanded', 'false');
	await expect(details).toHaveAttribute('aria-expanded', 'false');
	await expect(page.locator('aside[aria-label="Scene navigator"]')).toHaveCount(0);
	await expect(page.locator('#scene-card-details')).toHaveCount(0);
	await expect(card.getByTestId('scene-what-happens')).toBeVisible();
	await expect(board.locator('[contenteditable="true"]')).toHaveCount(0);
	await expect(board.getByRole('textbox', { name: /screenplay editor/i })).toHaveCount(0);
	await expect(card.locator('.scene-card__actions .btn--primary')).toHaveCount(1);
	await expect(card.getByRole('button', { name: 'Add before' })).toHaveCount(0);

	for (const control of [scenes, details, more, finish]) {
		const box = await control.boundingBox();
		expect(box).not.toBeNull();
		expect(box?.height).toBeGreaterThanOrEqual(32);
		expect(box?.height).toBeLessThanOrEqual(40);
	}

	await more.focus();
	await page.keyboard.press('Enter');
	const menu = card.getByRole('menu', { name: 'Scene actions' });
	await expect(menu).toBeVisible();
	await expect(more).toHaveAttribute('aria-expanded', 'true');
	await expect(menu.getByRole('menuitem', { name: 'Next scene' })).toBeFocused();
	await page.keyboard.press('End');
	await expect(menu.getByRole('menuitem', { name: 'Delete scene' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(more).toBeFocused();
	await expect(more).toHaveAttribute('aria-expanded', 'false');
	await expectNoSeriousAccessibilityViolations(page, '[data-testid="scene-card-board"]');
});

test.describe('touch comfort', () => {
	test.use({ hasTouch: true });

	test('keeps the compact Scene Card controls touchable on a coarse pointer', async ({ page }) => {
		const board = await openSceneCards(page);
		const card = board.locator('main.scene-card');

		for (const control of [
			board.getByRole('button', { name: 'Scenes' }),
			card.getByRole('button', { name: 'Details' }),
			card.getByRole('button', { name: 'More scene actions' }),
			card.getByRole('button', { name: 'Open Bound Script' }),
			card.getByRole('button', { name: 'Finish scene' })
		]) {
			const box = await control.boundingBox();
			expect(box).not.toBeNull();
			expect(box?.height).toBeGreaterThanOrEqual(44);
		}
	});
});

test('keeps spaces and the caret while typing inline titles and scene headings', async ({
	page
}) => {
	await openSeededProject(page);
	const title = page.getByRole('textbox', { name: 'Project title' });
	await title.click();
	await page.keyboard.press('Control+a');
	await page.keyboard.type('A Calm Working Title');
	await expect(title).toHaveValue('A Calm Working Title');
	expect(await title.evaluate((input) => (input as HTMLInputElement).selectionStart)).toBe(
		'A Calm Working Title'.length
	);

	await page
		.getByRole('group', { name: 'View' })
		.getByRole('button', { name: 'Scene Cards' })
		.click();
	const card = page.locator('main.scene-card');
	const heading = card.getByRole('textbox', { name: 'Scene heading' });
	await heading.click();
	await page.keyboard.press('Control+a');
	await page.keyboard.type('INT. CLOCK TOWER - NIGHT');
	await expect(heading).toHaveValue('INT. CLOCK TOWER - NIGHT');
	expect(await heading.evaluate((input) => (input as HTMLInputElement).selectionStart)).toBe(
		'INT. CLOCK TOWER - NIGHT'.length
	);

	await card.getByRole('button', { name: 'Details' }).click();
	const location = card.getByRole('combobox', { name: 'Location' });
	await location.click();
	await page.keyboard.press('Control+a');
	await page.keyboard.type('CLOCK TOWER');
	await expect(location).toHaveValue('CLOCK TOWER');
});

test('flushes a focused Scene Card before Home and restores its mode, scene, and text', async ({
	page
}) => {
	const board = await openSceneCards(page);
	let card = page.locator('main.scene-card');

	await card.getByRole('button', { name: 'More scene actions' }).click();
	await card
		.getByRole('menu', { name: 'Scene actions' })
		.getByRole('menuitem', { name: 'Add after' })
		.click();
	card = page.locator('main.scene-card');
	await expect(card).toHaveAccessibleName(/Scene 2:/);

	await page.getByRole('button', { name: 'Enter focus mode' }).click();
	await expect(board).toHaveClass(/is-focus/);
	await expect(card.getByRole('button', { name: 'Details' })).toHaveCount(0);
	await expect(card.getByRole('button', { name: 'More scene actions' })).toHaveCount(0);

	const marker = 'Focus home flush marker';
	const whatHappens = card.getByTestId('scene-what-happens');
	await whatHappens.click();
	await page.keyboard.type(marker);
	await expect(whatHappens).toHaveValue(marker);
	await page.locator('.focus-controls').getByRole('button', { name: 'Back to projects' }).click();
	await expect(page).toHaveURL('/projects');

	await page.getByText(SEEDED_PROJECT_TITLE, { exact: true }).first().click();
	await expect(page).toHaveURL(SEEDED_PROJECT_PATH);
	await expect(page.getByTestId('scene-card-board')).toBeVisible();
	card = page.locator('main.scene-card');
	await expect(card).toHaveAccessibleName(/Scene 2:/);
	await expect(card.getByTestId('scene-what-happens')).toHaveValue(marker);
	await expect(
		page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Scene Cards' })
	).toHaveAttribute('aria-pressed', 'true');
});

test('provides save-safe Home actions inside Project Settings and Print Preview', async ({
	page
}) => {
	await openSeededProject(page);
	await page.getByRole('button', { name: 'Project Settings' }).click();
	let dialog = page.getByRole('dialog', { name: 'Project settings' });
	await expect(dialog).toBeVisible();
	await dialog.getByLabel('Title').fill('The Last Broadcast Home Check');
	await dialog.getByRole('button', { name: 'Back to projects' }).click();
	await expect(page).toHaveURL('/projects');
	await expect(
		page.getByText('The Last Broadcast Home Check', { exact: true }).first()
	).toBeVisible();

	await page.getByText('The Last Broadcast Home Check', { exact: true }).first().click();
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		'The Last Broadcast Home Check'
	);
	await page.getByRole('button', { name: 'Preview' }).click();
	dialog = page.getByRole('dialog', { name: 'Print preview' });
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Back to projects' }).click();
	await expect(page).toHaveURL('/projects');
	await expect(
		page.getByText('The Last Broadcast Home Check', { exact: true }).first()
	).toBeVisible();
});

test('traps and restores focus in the mobile workspace drawer', async ({ page }) => {
	await page.setViewportSize({ width: 700, height: 760 });
	await openSeededProject(page);
	const trigger = page.getByRole('button', { name: 'Open workspace navigation' });
	await trigger.click();
	const drawer = page.getByRole('dialog', { name: 'Navigation' });
	const close = drawer.getByRole('button', { name: 'Close navigation' });
	await expect(close).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(drawer.getByRole('button', { name: 'Project Settings' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(drawer).toBeHidden();
	await expect(trigger).toBeFocused();
});

test('restores the Bound Script scroll position after Home', async ({ page }) => {
	await openSeededProject(page);
	const canvas = page.getByTestId('screenplay-canvas');
	const target = await canvas.evaluate((element) => {
		const maximum = element.scrollHeight - element.clientHeight;
		const next = Math.min(240, maximum);
		element.scrollTop = next;
		element.dispatchEvent(new Event('scroll'));
		return next;
	});
	expect(target).toBeGreaterThan(0);

	await page.getByRole('button', { name: 'Back to projects' }).click();
	await page.getByText(SEEDED_PROJECT_TITLE, { exact: true }).first().click();
	await expect
		.poll(() => canvas.evaluate((element) => element.scrollTop))
		.toBeGreaterThanOrEqual(target - 1);
});
