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

  await page.goto('/hub');
  await expect(page.getByRole('heading', { name: 'Concevoir avec précision.' })).toBeVisible();
  await expect(page.locator('.hub-hero-signature')).toHaveAttribute('src', '/assets/theme/brand-signature.webp');
  await expect(page.locator('.hub-hero-signature')).toBeVisible();
  const signatureLayout = await page.locator('.hub-hero-signature').evaluate((image) => {
    const hero = image.closest('.hub-hero');
    if (!hero) throw new Error('Hero introuvable');
    const imageRect = image.getBoundingClientRect();
    const heroRect = hero.getBoundingClientRect();
    return {
      imageWidth: imageRect.width,
      heroWidth: heroRect.width,
      imageHeight: imageRect.height,
      heroHeight: heroRect.height,
      viewportWidth: window.innerWidth,
      borderWidth: getComputedStyle(image).borderTopWidth,
    };
  });
  expect(signatureLayout.heroWidth).toBe(signatureLayout.viewportWidth);
  expect(Math.abs(signatureLayout.imageWidth - signatureLayout.heroWidth)).toBeLessThan(1);
  expect(Math.abs(signatureLayout.imageHeight - signatureLayout.heroHeight)).toBeLessThan(1);
  expect(signatureLayout.borderWidth).toBe('0px');
  const filmLayout = await page.locator('.hub-film-frame').evaluate((frame) => {
    const rect = frame.getBoundingClientRect();
    const video = frame.querySelector('video');
    return {
      ratio: rect.height / rect.width,
      nativeControls: video?.controls ?? null,
      actionButtons: [...frame.parentElement?.querySelectorAll('.hub-film-actions button') ?? []].map((button) => button.textContent?.trim()),
    };
  });
  expect(filmLayout.ratio).toBeCloseTo(44 / 37, 2);
  expect(filmLayout.nativeControls).toBe(false);
  expect(filmLayout.actionButtons).toHaveLength(2);
  expect(filmLayout.actionButtons.join(' ')).not.toContain('Rejouer');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/assets/theme/brand-signature.webp');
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

  await page.getByLabel('Saisir une commande CAO').fill('L 0,0 10,0');
  await page.getByRole('button', { name: 'Exécuter', exact: true }).click();
  await expect(page.locator('.console-entry.ok')).toContainText('LINE');
  await expect(page.locator('.status-message')).toContainText('1 entité(s)');
  await page.getByRole('button', { name: 'Cercle', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cercle', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await expect(page.locator('.property-editor')).toBeVisible();
  await page.getByLabel('Début X', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Appliquer les modifications' }).click();
  await expect(page.locator('.property-card')).toContainText('Début (1.00');

  await page.getByLabel('Saisir une commande CAO').fill('INSERT BLOC_ABSENT');
  await page.getByRole('button', { name: 'Exécuter', exact: true }).click();
  await expect(page.locator('.console-entry.error')).toContainText('introuvable');

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await expect(page.locator('.status-bar .sync-status')).toContainText('Local');
  expect(syncRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test('paramètres distinguent Arena et Hugging Face avec des contrats de santé validés', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route('**/api/ai/huggingface/health', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      configured: true,
      reachable: true,
      latencyMs: 12,
      model: 'blueprint-test',
      capabilities: ['blueprint-chat'],
    }),
  }));

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Providers IA serveur', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tester Hugging Face', exact: true }).click();
  await expect(page.locator('.settings-ai-status').filter({ hasText: 'Hugging Face accessible' })).toContainText('blueprint-test');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  expect(errors).toEqual([]);
});
