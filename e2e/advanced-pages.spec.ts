import { expect, test } from '@playwright/test';

test('Hub groupe Doom Solutions et les runtimes dans Advanced pages', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => window.sessionStorage.setItem('ryad.doom-solutions.intro.v1', 'seen'));
  await page.goto('/hub');
  const advanced = page.locator('#advanced-pages');
  await expect(advanced).toBeVisible();
  await expect(advanced.locator('.hub-advanced-card')).toHaveCount(5);
  await expect(advanced.getByRole('link', { name: /MechAgent/ })).toBeVisible();
  await expect(advanced.getByRole('link', { name: /Doom Solutions/ })).toBeVisible();
  await expect(advanced.getByRole('link', { name: /Blender/ })).toBeVisible();
  await expect(advanced.getByRole('link', { name: /Godot/ })).toBeVisible();
  await expect(advanced.getByRole('link', { name: /Unreal Engine/ })).toBeVisible();
  for (const [name, route] of [
    ['MechAgent', '/mech-agent'],
    ['Doom Solutions', '/robotics'],
    ['Blender', '/engines/blender'],
    ['Godot', '/engines/godot'],
    ['Unreal Engine', '/engines/unreal'],
  ] as const) {
    await expect(advanced.getByRole('link', { name: new RegExp(name) })).toHaveAttribute('href', route);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  await page.goto('/robotics');
  await expect(page.getByRole('heading', { name: 'Doom Solutions', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navigation Doom Solutions' }).getByRole('link', { name: 'Advanced pages', exact: true })).toBeVisible();
  await expect(page.locator('#doom-environments .doom-environment-card')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  expect(errors).toEqual([]);
});
