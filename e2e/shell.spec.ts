import { expect, test } from '@playwright/test';

test('shell vierge, CLI réelle et canari sans erreur console', async ({ page }) => {
  const errors: string[] = [];
  const syncRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/sync/operations') syncRequests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Concevoir avec précision.' })).toBeVisible();
  await page.goto('/studio/cad-2d');
  await expect(page.locator('.app-shell')).toBeVisible();
  await expect(page.locator('.context-drawer')).toBeVisible();
  await expect(page.locator('.cad-canvas')).toBeVisible();
  await expect(page.getByText('Document vierge', { exact: true })).toBeVisible();

  const versionResponse = await page.request.get('/api/version');
  expect(versionResponse.ok()).toBeTruthy();
  const version = await versionResponse.json();
  expect(typeof version.sha).toBe('string');
  expect(version.sha.length).toBeGreaterThan(0);
  await expect(page.locator('.build-indicator')).toContainText('build ');

  await page.getByLabel('Type a command').fill('L 0,0 10,0');
  await page.getByRole('button', { name: 'Exécuter', exact: true }).click();
  await expect(page.locator('.console-entry.ok')).toContainText('LINE');
  await expect(page.locator('.status-message')).toContainText('1 entité(s)');

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await expect(page.locator('.status-bar .sync-status')).toContainText('Local');
  expect(syncRequests).toEqual([]);
  expect(errors).toEqual([]);
});
