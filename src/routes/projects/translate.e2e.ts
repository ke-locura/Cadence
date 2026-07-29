import { expect, test, type Page } from '@playwright/test';

/**
 * Screenplay translation as a writer meets it. The engine is the browser's
 * on-device translator, which a test browser may or may not ship, so these
 * tests pin what must hold either way: the flow is reachable, the dialog is
 * honest about what it will do and what it cannot do, and the original
 * project is never touched.
 */

async function openSeededProject(page: Page): Promise<void> {
	await page.goto('/projects/the-last-broadcast');
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		'The Last Broadcast'
	);
}

async function openTranslateDialog(page: Page) {
	await openSeededProject(page);
	await page.getByRole('button', { name: 'File' }).click();
	await page.getByRole('menuitem', { name: 'Translate Screenplay' }).click();
	const dialog = page.getByRole('dialog', { name: 'Translate screenplay' });
	await expect(dialog).toBeVisible();
	return dialog;
}

test('the translate flow is reachable from the File menu and says what it does', async ({
	page
}) => {
	const dialog = await openTranslateDialog(page);

	// The commitment is stated before anything happens, not after.
	await expect(dialog.getByText('The original is never changed.')).toBeVisible();
	await expect(dialog.getByRole('combobox', { name: 'Target language' })).toBeVisible();
	await expect(dialog.getByText(/passages? to translate, on this device/)).toBeVisible();

	// Nothing is offered until a language is chosen.
	await expect(dialog.getByRole('button', { name: 'Translate', exact: true })).toBeDisabled();
});

test('translating either completes into a review or explains itself, and never touches the original', async ({
	page
}) => {
	const dialog = await openTranslateDialog(page);

	await dialog.getByRole('combobox', { name: 'Target language' }).selectOption('fr');
	await dialog.getByRole('button', { name: 'Translate', exact: true }).click();

	// The dialog must land in one of its two honest terminal states: a review
	// of real translations, or a plain-language account of why not.
	const review = dialog.getByRole('button', { name: 'Create translated copy' });
	const explanation = dialog.getByRole('alert');
	await expect(review.or(explanation).first()).toBeVisible({ timeout: 120_000 });

	if (await review.isVisible()) {
		await expect(dialog.getByText(/Translated \d+ passages?\./)).toBeVisible();
		await expect(dialog.getByText('The Last Broadcast (Français)')).toBeVisible();
	} else {
		await expect(explanation).toContainText(/browser|device/i);
	}

	// Either way, the original is exactly where it was, under its own name.
	await dialog.getByRole('button', { name: /Cancel|Discard/ }).click();
	await page.goto('/projects');
	await expect(page.getByRole('link', { name: 'The Last Broadcast', exact: true })).toBeVisible();
});

test('escape leaves the dialog without translating anything', async ({ page }) => {
	const dialog = await openTranslateDialog(page);

	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	// The editor is still live underneath.
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		'The Last Broadcast'
	);
});
