import { expect, test } from '@playwright/test';

test.setTimeout(120_000);

test('MechAgent compile un cube et une équerre percée dans le Worker OpenSCAD', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await page.goto('/mech-agent');
  await expect(page.getByRole('heading', { name: /MechAgent/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Code .SCAD' }).click();
  await page.getByLabel('Code OpenSCAD').fill('cube([10, 10, 10]);');
  await page.getByRole('button', { name: 'Appliquer le code' }).click();
  await expect(page.locator('.mech-metrics')).toContainText('12', { timeout: 120_000 });
  await expect(page.locator('.mech-metrics')).toContainText('10.00 × 10.00 × 10.00 mm');
  await expect(page.locator('.mech-compile-error')).toHaveCount(0);

  await page.getByRole('button', { name: /Équerre nid d’abeilles/ }).click();
  await expect(page.locator('.mech-metrics')).toContainText('80.00 × 80.00 × 5.00 mm', { timeout: 120_000 });
  await expect(page.locator('.mech-metrics')).not.toContainText('10.00 × 10.00 × 10.00 mm');
  await expect(page.locator('.mech-compile-error')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
