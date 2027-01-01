import { expect, test } from '@playwright/test';

test('CADAM est l’entrée principale sans dépendance à l’authentification', async ({ page }) => {
  const errors: string[] = [];
  const authRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname.endsWith('supabase.co') || url.pathname.startsWith('/auth/v1')) authRequests.push(request.url());
  });

  await page.goto('/');
  await expect(page.locator('.cadam-shell')).toBeVisible();
  await expect(page.getByRole('heading', { name: /CADAM/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Générer avec Adam.new' })).toBeVisible();
  expect(authRequests).toEqual([]);
  expect(errors).toEqual([]);
});
