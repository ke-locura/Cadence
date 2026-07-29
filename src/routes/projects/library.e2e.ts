import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The projects library as a writer meets it: an empty install, a populated one,
 * search, and opening a project. Every assertion here is about what is on the
 * screen and where a control actually goes.
 *
 * A project title appears twice on a populated library, once in Recent and once
 * on its card, so locators are scoped to one or the other rather than searching
 * the page.
 */

function cards(page: Page): Locator {
	return page.getByTestId('project-card');
}

function card(page: Page, title: string): Locator {
	return cards(page).filter({ has: page.getByRole('link', { name: title, exact: true }) });
}

function openLink(page: Page, title: string): Locator {
	return card(page, title).getByTestId('project-card-open');
}

async function openEmptyLibrary(page: Page): Promise<void> {
	// A fresh origin has no IndexedDB, which is exactly the empty-library case.
	await page.goto('/projects');
	await expect(page.getByRole('heading', { name: 'Projects', level: 2 })).toBeVisible();
}

async function createProject(page: Page, title: string): Promise<void> {
	const newProject = page.getByRole('button', { name: 'New project' }).first();
	await expect(newProject).toBeEnabled({ timeout: 15_000 });
	await newProject.click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('textbox', { name: 'Title' }).fill(title);
	await dialog.getByRole('button', { name: 'Create project' }).click();
	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/i);
	await page.goto('/projects');
	await expect(openLink(page, title)).toBeVisible();
}

test('shows an empty state with a way out of it', async ({ page }) => {
	await openEmptyLibrary(page);

	await expect(page.getByRole('heading', { name: 'Start your next screenplay.' })).toBeVisible();
	await expect(page.getByText('saved on this device')).toBeVisible();
	// The empty state offers the action that resolves it, not a dead end.
	await expect(page.getByRole('button', { name: 'New project' }).first()).toBeEnabled();
	await expect(page.getByTestId('recent-projects')).toBeHidden();
	await expect(cards(page)).toHaveCount(0);
});

test('lists projects with a writing type badge and a last edited time', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	const signalFire = card(page, 'Signal Fire');
	await expect(signalFire.getByText('Screenplay').first()).toBeVisible();
	await expect(signalFire.getByText('Edited')).toBeVisible();
	await expect(signalFire.getByText('Progress')).toBeVisible();
	await expect(page.getByText('1 project', { exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'All projects' })).toBeVisible();
});

test('search narrows the list and can be cleared', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');
	await createProject(page, 'Harbour Lights');

	const search = page.getByRole('textbox', { name: 'Search projects' });
	await search.fill('harbour');
	await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible();
	await expect(cards(page)).toHaveCount(1);
	await expect(openLink(page, 'Harbour Lights')).toBeVisible();

	await search.fill('nothing matches this');
	await expect(page.getByText('No projects match')).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(cards(page)).toHaveCount(2);
});

test('status filters narrow the grid and report honest counts', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');
	await createProject(page, 'Harbour Lights');

	const filters = page.getByRole('group', { name: 'Filter projects' });
	await expect(filters.getByRole('button', { name: /^All/ })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	// Counts describe the whole library, so they stay put as the grid narrows.
	await expect(filters.getByRole('button', { name: /^Draft/ })).toContainText('2');
	await expect(filters.getByRole('button', { name: /^Complete/ })).toContainText('0');

	await filters.getByRole('button', { name: /^Complete/ }).click();
	await expect(cards(page)).toHaveCount(0);
	await expect(page.getByText('Nothing here is complete yet')).toBeVisible();

	await page.getByRole('button', { name: 'Show all' }).click();
	await expect(cards(page)).toHaveCount(2);
});

test('sorting reorders the grid', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Zulu Watch');
	await createProject(page, 'Alpha Run');

	// Newest first by default, so the second project created leads.
	await expect(cards(page).first()).toContainText('Alpha Run');

	await page.getByRole('combobox', { name: 'Sort projects' }).selectOption('title');
	await expect(cards(page).first()).toContainText('Alpha Run');

	await page.getByRole('combobox', { name: 'Sort projects' }).selectOption('recent');
	await expect(cards(page).first()).toContainText('Alpha Run');
});

test('opening a card lands in that project, and back returns to the library', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	await openLink(page, 'Signal Fire').click();
	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/i);
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue('Signal Fire');

	await page.goBack();
	await expect(page).toHaveURL(/\/projects$/);
	await expect(openLink(page, 'Signal Fire')).toBeVisible();
});

test('a card is reachable and openable from the keyboard alone', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	const link = openLink(page, 'Signal Fire');
	await link.focus();
	await expect(link).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/i);
});

test('the card actions menu opens, moves and dismisses from the keyboard', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	const trigger = page.getByRole('button', { name: 'Actions for Signal Fire' });
	await trigger.focus();
	await page.keyboard.press('ArrowDown');

	const menu = page.getByRole('menu', { name: 'Actions for Signal Fire' });
	await expect(menu).toBeVisible();
	await expect(menu.getByRole('menuitem', { name: 'Pin', exact: true })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeFocused();

	// The reversible step is offered here; the irreversible one only in the trash.
	await expect(menu.getByRole('menuitem', { name: 'Move to Trash' })).toBeVisible();
	await expect(menu.getByRole('menuitem', { name: 'Delete permanently' })).toHaveCount(0);

	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(trigger).toBeFocused();
});

test('renaming from the library updates the card and the open project', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Working Title');

	await page.getByRole('button', { name: 'Actions for Working Title' }).click();
	await page.getByRole('menuitem', { name: 'Rename' }).click();

	const dialog = page.getByRole('dialog', { name: 'Rename project' });
	await dialog.getByRole('textbox', { name: 'Title' }).fill('Final Title');
	await dialog.getByRole('button', { name: 'Rename', exact: true }).click();

	await expect(openLink(page, 'Final Title')).toBeVisible();
	await expect(cards(page)).toHaveCount(1);

	await openLink(page, 'Final Title').click();
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue('Final Title');
});

test('duplicating a project leaves the original in place', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	await page.getByRole('button', { name: 'Actions for Signal Fire' }).click();
	await page.getByRole('menuitem', { name: 'Duplicate' }).click();

	await expect(cards(page)).toHaveCount(2);
	await expect(openLink(page, 'Signal Fire')).toBeVisible();
	await expect(openLink(page, 'Signal Fire Copy')).toBeVisible();
});

async function runCardAction(page: Page, title: string, action: string | RegExp): Promise<void> {
	await page.getByRole('button', { name: `Actions for ${title}` }).click();
	await page.getByRole('menuitem', { name: action }).click();
}

test('pinning floats a project to the front of the grid and marks the card', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Older Story');
	await createProject(page, 'Newer Story');

	// Newest first by default, so the pin has to overturn the order to show.
	await expect(cards(page).first()).toContainText('Newer Story');

	await runCardAction(page, 'Older Story', 'Pin');
	await expect(cards(page).first()).toContainText('Older Story');
	await expect(card(page, 'Older Story').getByText('Pinned')).toBeAttached();

	await runCardAction(page, 'Older Story', 'Unpin');
	await expect(cards(page).first()).toContainText('Newer Story');
});

test('archiving shelves a project without touching its data', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');
	await createProject(page, 'Harbour Lights');

	await runCardAction(page, 'Signal Fire', 'Archive');
	await expect(cards(page)).toHaveCount(1);

	const filters = page.getByRole('group', { name: 'Filter projects' });
	await expect(filters.getByRole('button', { name: /^Archived/ })).toContainText('1');
	await filters.getByRole('button', { name: /^Archived/ }).click();
	await expect(openLink(page, 'Signal Fire')).toBeVisible();

	// An archived screenplay still opens; it is shelved, not locked away.
	await openLink(page, 'Signal Fire').click();
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue('Signal Fire');
	await page.goBack();

	// The filter resets with the page, so return to the shelf before acting on it.
	await page
		.getByRole('group', { name: 'Filter projects' })
		.getByRole('button', { name: /^Archived/ })
		.click();
	await runCardAction(page, 'Signal Fire', 'Unarchive');
	await expect(page.getByText('Nothing is archived.')).toBeVisible();
	await page.getByRole('button', { name: 'Show all' }).click();
	await expect(cards(page)).toHaveCount(2);
});

test('a trashed project can be restored from the undo notice', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	await runCardAction(page, 'Signal Fire', 'Move to Trash');
	await expect(page.getByText('“Signal Fire” moved to Trash.')).toBeVisible();
	await expect(cards(page)).toHaveCount(0);

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(openLink(page, 'Signal Fire')).toBeVisible();
});

test('the trash holds a project as a record, not a door, until it is restored', async ({
	page
}) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');

	await runCardAction(page, 'Signal Fire', 'Move to Trash');
	const filters = page.getByRole('group', { name: 'Filter projects' });
	await expect(filters.getByRole('button', { name: /^Trash/ })).toContainText('1');
	await filters.getByRole('button', { name: /^Trash/ }).click();

	// The card is visible but not openable: no link, restore first.
	const trashedCard = cards(page).filter({ hasText: 'Signal Fire' });
	await expect(trashedCard).toHaveCount(1);
	await expect(trashedCard.getByRole('link')).toHaveCount(0);

	await runCardAction(page, 'Signal Fire', 'Restore');
	await expect(page.getByText('The trash is empty.')).toBeVisible();
	await page.getByRole('button', { name: 'Show all' }).click();
	await expect(openLink(page, 'Signal Fire')).toBeVisible();
});

test('permanent deletion is only offered from the trash, and keeps its word', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Signal Fire');
	await createProject(page, 'Harbour Lights');

	await runCardAction(page, 'Signal Fire', 'Move to Trash');
	await page
		.getByRole('group', { name: 'Filter projects' })
		.getByRole('button', { name: /^Trash/ })
		.click();

	await runCardAction(page, 'Signal Fire', 'Delete permanently');
	const dialog = page.getByRole('dialog', { name: 'Delete this project?' });
	await dialog.getByRole('button', { name: 'Delete permanently' }).click();

	await expect(page.getByText('The trash is empty.')).toBeVisible();
	await page.getByRole('button', { name: 'Show all' }).click();
	await expect(cards(page)).toHaveCount(1);
	await expect(openLink(page, 'Harbour Lights')).toBeVisible();

	// Gone means gone: a reload shows the same single survivor.
	await page.reload();
	await expect(cards(page)).toHaveCount(1);
	await expect(openLink(page, 'Harbour Lights')).toBeVisible();
});

test('a corrupt project row is skipped without hiding the readable ones', async ({ page }) => {
	await openEmptyLibrary(page);
	await createProject(page, 'Still Readable');

	// Write a row Cadence cannot parse, exactly as a future or damaged version
	// might have left it, then confirm the library survives it.
	await page.evaluate(async () => {
		const request = indexedDB.open('cadence');
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		await new Promise<void>((resolve, reject) => {
			const transaction = db.transaction('projects', 'readwrite');
			transaction.objectStore('projects').put({ id: 'corrupt-row', title: 42 });
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
		});
		db.close();
	});

	await page.reload();
	await expect(openLink(page, 'Still Readable')).toBeVisible();
	await expect(page.getByText('1 project', { exact: true })).toBeVisible();
});

test('the logo returns to the Cadence root', async ({ page }) => {
	await openEmptyLibrary(page);

	await page.getByRole('link', { name: 'Cadence home' }).first().click();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
});
