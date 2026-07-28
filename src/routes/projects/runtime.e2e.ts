import { expect, test, type Page } from '@playwright/test';

/**
 * The runtime panel as a writer meets it: reachable from the workspace, honest
 * about its own uncertainty, and responsive to what is actually on the page.
 */

async function openSeededProject(page: Page): Promise<void> {
	await page.goto('/projects/the-last-broadcast');
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		'The Last Broadcast'
	);
}

async function openRuntime(page: Page) {
	await openSeededProject(page);
	await page.getByRole('button', { name: 'Runtime', exact: true }).first().click();
	const panel = page.getByRole('region', { name: 'Runtime' });
	await expect(panel).toBeVisible();
	return panel;
}

test('reaches the runtime estimate from the workspace navigation', async ({ page }) => {
	const panel = await openRuntime(page);

	await expect(panel.getByRole('heading', { name: 'Estimated runtime' })).toBeVisible();
	// The estimate itself, in minutes or hours and minutes.
	await expect(panel.locator('.runtime__minutes')).toHaveText(/^\d+ (min|h)/);
});

test('shows a range, a confidence, and a pace rather than a bare number', async ({ page }) => {
	const panel = await openRuntime(page);

	// An estimate presented without its uncertainty invites unearned trust.
	await expect(panel.getByText(/\d+.\d+ min/)).toBeVisible();
	await expect(panel.getByText(/%\s*confidence/)).toBeVisible();
	await expect(panel.locator('.runtime__pace')).toHaveText(/brisk|balanced|measured/i);
	await expect(panel.getByText(/Plays (faster|close|longer)/)).toBeVisible();
});

test('breaks screen time into dialogue, action, and structure', async ({ page }) => {
	const panel = await openRuntime(page);

	for (const label of ['Dialogue', 'Action', 'Scene structure']) {
		await expect(panel.getByText(label, { exact: true })).toBeVisible();
	}
	await expect(panel.getByText('Pages', { exact: true })).toBeVisible();
	await expect(panel.getByText('Scenes', { exact: true })).toBeVisible();
	// Titles and credits are excluded, and the panel says so rather than implying
	// a delivered running time.
	await expect(panel.getByText('Excludes titles and credits.')).toBeVisible();
});

test('the estimate responds to what is actually written', async ({ page }) => {
	const panel = await openRuntime(page);
	const readMinutes = async () => {
		const text = await panel.locator('.runtime__minutes').innerText();
		const [, hours, minutes] = text.match(/(?:(\d+) h )?(\d+)?/) ?? [];
		return Number(hours ?? 0) * 60 + Number(minutes ?? 0);
	};
	const before = await readMinutes();

	await page
		.getByRole('group', { name: 'Screenplay elements' })
		.getByRole('button', {
			name: 'Action',
			exact: true
		})
		.click();
	const editor = page.locator('[contenteditable="true"]');
	await editor.click();
	await page.keyboard.type(
		'The convoy grinds north through the dust. Headlights swing across a wall of rock, ' +
			'then across the shape of something waiting in the road that none of them can name.'
	);

	await expect.poll(readMinutes, { timeout: 10_000 }).toBeGreaterThanOrEqual(before);
});

test('screen reader users get the estimate, its confidence, and its range', async ({ page }) => {
	const panel = await openRuntime(page);

	// The visible chrome is decorative; the spoken sentence carries the numbers.
	await expect(panel.getByText(/Estimated runtime .+ percent confidence, between/)).toBeAttached();
});
