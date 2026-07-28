import { expect, test, type Page } from '@playwright/test';

const visibleGlobalNavigation = [
	{ id: 'home', label: 'Home', path: '/', icon: 'home' },
	{ id: 'projects', label: 'Projects', path: '/projects', icon: 'projects' }
] as const;

function collectConsoleErrors(page: Page): string[] {
	const errors: string[] = [];
	const expectedTransitionChurn = /Transition was skipped|navigation aborted/iu;
	page.on('pageerror', (error) => {
		if (!expectedTransitionChurn.test(error.message)) errors.push(error.message);
	});
	page.on('console', (message) => {
		if (message.type() === 'error' && !expectedTransitionChurn.test(message.text())) {
			errors.push(message.text());
		}
	});
	return errors;
}

function primaryNavigation(page: Page) {
	return page.getByRole('navigation', { name: 'Primary' }).first();
}

test('every visible global navigation item reaches its registered page', async ({ page }) => {
	const browserErrors = collectConsoleErrors(page);

	for (const item of visibleGlobalNavigation) {
		await page.goto(item.id === 'home' ? '/projects' : '/');
		const link = primaryNavigation(page).getByRole('link', { name: item.label, exact: true });
		await expect(link).toHaveAttribute('href', item.path);
		await expect(link.locator(`[data-icon="${item.icon}"]`)).toBeVisible();
		await link.click();

		await expect(page).toHaveURL(item.path);
		await expect(page.getByText('404', { exact: true })).toHaveCount(0);
		if (item.id === 'home') {
			await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
			await expect(page.getByRole('navigation', { name: 'Home actions' })).toBeVisible();
		} else {
			await expect(page.getByRole('heading', { name: 'Projects' }).first()).toBeVisible();
			await expect(page.getByRole('button', { name: 'New project' }).first()).toBeEnabled();
		}
	}

	expect(browserErrors).toEqual([]);
});

test('Home, Projects, logo, browser history, and keyboard navigation stay truthful', async ({
	page
}) => {
	const browserErrors = collectConsoleErrors(page);
	await page.goto('/projects');

	const primary = primaryNavigation(page);
	const home = primary.getByRole('link', { name: 'Home', exact: true });
	const projects = primary.getByRole('link', { name: 'Projects', exact: true });
	await expect(home.locator('[data-icon="home"]')).toBeVisible();
	await expect(projects.locator('[data-icon="projects"]')).toBeVisible();
	await expect(projects).toHaveAttribute('aria-current', 'page');
	await expect(
		page.getByRole('button', { name: 'New project' }).locator('[data-icon="plus"]')
	).toBeVisible();

	await home.focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/');
	await expect(primaryNavigation(page).getByRole('link', { name: 'Home' })).toHaveAttribute(
		'aria-current',
		'page'
	);

	await page.getByRole('link', { name: 'Open Projects' }).click();
	await expect(page).toHaveURL('/projects');
	await page.goBack();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
	await page.goForward();
	await expect(page).toHaveURL('/projects');
	await expect(page.getByRole('heading', { name: 'Projects' }).first()).toBeVisible();

	await page.getByRole('link', { name: 'Cadence home' }).first().click();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
	expect(browserErrors).toEqual([]);
});

test('New Screenplay persists, opens, reloads, and becomes Continue', async ({ page }) => {
	const browserErrors = collectConsoleErrors(page);
	await page.goto('/');

	await expect(page.getByRole('link', { name: 'New Novel' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: /Import/ })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Continue' })).toHaveCount(0);

	const newScreenplay = page.getByRole('link', { name: 'New Screenplay' });
	await expect(newScreenplay.locator('[data-icon="script"]')).toBeVisible();
	await newScreenplay.click();
	await expect(page).toHaveURL('/projects/new?type=screenplay');

	let dialog = page.getByRole('dialog', { name: 'New screenplay' });
	await expect(dialog).toBeVisible();
	await page.reload();
	dialog = page.getByRole('dialog', { name: 'New screenplay' });
	await expect(dialog).toBeVisible();
	await dialog.getByRole('textbox', { name: 'Title' }).fill('Navigation Proof');
	await dialog.getByRole('button', { name: 'Create project' }).click();

	await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+$/iu);
	const projectUrl = page.url();
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		'Navigation Proof'
	);
	await expect(
		page.getByRole('button', { name: 'Back to projects' }).locator('[data-icon="arrow-left"]')
	).toBeVisible();
	await page.reload();
	await expect(page.getByRole('textbox', { name: 'Project title' })).toHaveValue(
		'Navigation Proof'
	);

	await page.getByRole('button', { name: 'Back to projects' }).click();
	await expect(page).toHaveURL('/projects');
	await primaryNavigation(page).getByRole('link', { name: 'Home' }).click();
	await expect(page).toHaveURL('/');
	const continueLink = page.getByRole('link', { name: /Continue/ });
	await expect(continueLink).toContainText('Navigation Proof');
	await continueLink.click();
	await expect(page).toHaveURL(projectUrl);

	expect(browserErrors).toEqual([]);
});

test.describe('mobile navigation', () => {
	test.use({ viewport: { width: 390, height: 780 } });

	test('opens with Space and follows a drawer link with Enter', async ({ page }) => {
		const browserErrors = collectConsoleErrors(page);
		await page.goto('/');

		const trigger = page.getByRole('button', { name: 'Open navigation' });
		await trigger.focus();
		await page.keyboard.press('Space');
		const drawer = page.getByRole('dialog', { name: 'Navigation' });
		await expect(drawer).toBeVisible();
		await expect(drawer.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute(
			'aria-current',
			'page'
		);

		const projects = drawer.getByRole('link', { name: 'Projects', exact: true });
		await projects.focus();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL('/projects');
		await expect(page.getByRole('heading', { name: 'Projects' }).first()).toBeVisible();
		expect(browserErrors).toEqual([]);
	});
});

test('theme mode changes smoothly and persists across reloads', async ({ page }) => {
	await page.goto('/');
	const toggle = page
		.getByRole('button', { name: /Switch to light mode|Switch to dark mode/ })
		.first();
	await expect(toggle).toBeEnabled();
	const initial = await page.locator('html').getAttribute('data-theme');
	await toggle.click();
	const changed = initial === 'light' ? 'dark' : 'light';
	await expect(page.locator('html')).toHaveAttribute('data-theme', changed);
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', changed);
});
