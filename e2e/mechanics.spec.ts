import { expect, test } from '@playwright/test';

test('laboratoire mécanique : presets, worker, thèmes et export LaTeX', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/studio/mechanics-lab');
  await expect(page.getByRole('heading', { name: 'Mécanique Lab', exact: true })).toBeVisible();
  await expect(page.getByTestId('mechanics-svg')).toBeVisible();
  await expect(page.getByTestId('mechanics-charts').locator('.mechanics-chart')).toHaveCount(4);

  const preset = page.locator('select[aria-label="Sélecteur de montage"]');
  for (const value of ['inclined_plane', 'spring_mass_damper', 'pendulum', 'atwood_pulley', 'projectile', 'custom']) {
    await preset.selectOption(value);
    await expect(page.getByTestId('mechanics-svg')).toBeVisible();
  }
  await preset.selectOption('inclined_plane');
  await page.getByRole('button', { name: 'Probabiliste', exact: true }).click();
  await expect(page.locator('.mechanics-probability-panel')).toContainText('Trages / seed', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Cathédrale', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cathedral');
  await page.getByRole('button', { name: 'Studio', exact: true }).click();

  const details = page.locator('.mechanics-export');
  if (!await details.evaluate((element) => element.open)) await page.locator('.mechanics-export summary').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Rapport LaTeX', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('mechanics-report.tex');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  expect(errors).toEqual([]);
});

test('copilote mécanique : proposition de patch validée puis appliquée', async ({ page }) => {
  await page.route('**/api/mechanics/ask', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        answer: 'La masse devient 2 kg.',
        modelUsed: 'mechanics-e2e-test',
        latencyMs: 1,
        suggestedPatch: { 'bodies[0].massKg': 2 },
        summaryMetrics: {},
      }),
    });
  });
  await page.goto('/studio/mechanics-lab');
  await page.getByRole('tab', { name: /Chat IA/ }).click();
  await page.getByLabel('Question mécanique libre').fill('Modifie la masse');
  await page.getByRole('button', { name: 'Envoyer à l’IA serveur' }).click();
  await expect(page.getByText('La masse devient 2 kg.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Appliquer au montage', exact: true }).click();
  await expect(page.getByText('Patch validé et appliqué au montage. La simulation a été réinitialisée.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Masse', { exact: true })).toHaveValue('2');
});
