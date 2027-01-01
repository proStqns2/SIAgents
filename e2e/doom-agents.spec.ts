import { expect, test } from '@playwright/test';

test('Doom expose les domaines et envoie une vraie requête au fournisseur configuré', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => window.sessionStorage.setItem('ryad.doom-solutions.intro.v1', 'seen'));
  await page.route('**/api/doom/ask', async (route) => {
    const body = route.request().postDataJSON() as { domain: string; provider: string; question: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        answer: `Réponse upstream pour ${body.domain}`,
        modelUsed: 'doom-e2e-model',
        latencyMs: 12,
        provider: body.provider,
        domain: body.domain,
      }),
    });
  });

  await page.goto('/robotics');
  await expect(page.locator('#doom-agents')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(5);
  await expect(page.locator('[data-domain-mark]')).toHaveCount(6);
  await expect(page.getByRole('link', { name: 'Explorer les agents' })).toHaveAttribute('href', '#doom-agents');
  await expect(page.locator('#doom-ai-provider option')).toHaveCount(4);
  await expect(page.locator('#doom-ai-provider option[value="gemini"]')).toBeAttached();
  await expect(page.locator('#doom-ai-provider option[value="openrouter"]')).toBeAttached();
  await page.getByRole('tab', { name: /Génie civil/ }).click();
  await page.locator('#doom-ai-provider').selectOption('huggingface');
  await page.getByLabel('Question pour Génie civil').fill('Dimensionne cette poutre');
  await page.getByRole('button', { name: 'Envoyer à l’agent' }).click();
  await expect(page.getByText('Réponse upstream pour civil', { exact: true })).toBeVisible();
  await expect(page.getByTestId('doom-response-meta')).toContainText('doom-e2e-model');

  await page.getByRole('tab', { name: /Informatique/ }).click();
  await expect(page.getByTestId('doom-agent-messages').getByText('Réponse upstream pour civil', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Question pour Informatique')).toBeVisible();
  expect(errors).toEqual([]);
});

test('la page dédiée Doom Agent navigue par domaine et conserve le chat serveur', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => window.sessionStorage.setItem('ryad.doom-solutions.intro.v1', 'seen'));
  await page.route('**/api/doom/health*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        providers: ['arena', 'huggingface', 'gemini', 'openrouter'].map((provider) => ({
          provider,
          configured: true,
          reachable: true,
          model: `${provider}-test`,
        })),
      }),
    });
  });
  await page.route('**/api/doom/ask', async (route) => {
    const body = route.request().postDataJSON() as { domain: string; provider: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        answer: `Réponse dédiée pour ${body.domain}`,
        modelUsed: 'doom-page-model',
        latencyMs: 18,
        provider: body.provider,
        domain: body.domain,
      }),
    });
  });

  await page.goto('/doom-solutions/doom-agent?domain=electronics');
  await expect(page.locator('main[data-page="doom-agent"]')).toBeVisible();
  await expect(page.locator('#doom-agent-console')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Électronique/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Question pour Électronique')).toBeVisible();

  await page.locator('.doom-agent-catalog-card[data-domain="civil"]').click();
  await expect(page).toHaveURL(/domain=civil/);
  await expect(page.getByRole('tab', { name: /Génie civil/ })).toHaveAttribute('aria-selected', 'true');
  await page.locator('#doom-ai-provider').selectOption('openrouter');
  await page.getByLabel('Question pour Génie civil').fill('Vérifier la poutre');
  await page.getByRole('button', { name: 'Envoyer à l’agent' }).click();
  await expect(page.getByText('Réponse dédiée pour civil', { exact: true })).toBeVisible();
  await expect(page.getByTestId('doom-response-meta')).toContainText('doom-page-model');

  await page.getByRole('link', { name: 'Vue d’ensemble', exact: true }).click();
  await expect(page.locator('#doom-agents')).toBeVisible();
  expect(errors).toEqual([]);
});

test('le teaser affiche Ryad et l’intro occupe toute la viewport', async ({ page, browser }) => {
  await page.addInitScript(() => window.sessionStorage.setItem('ryad.doom-solutions.intro.v1', 'seen'));
  await page.goto('/robotics');
  const video = page.locator('.doom-film video');
  await video.waitFor();
  await page.waitForFunction(() => {
    const element = document.querySelector<HTMLVideoElement>('.doom-film video');
    return Boolean(element && Number.isFinite(element.duration) && element.duration > 0);
  });
  await video.evaluate((element) => { element.currentTime = Math.max(0, element.duration - 0.05); });
  await expect(page.locator('.doom-film-end-logo')).toBeVisible();
  await expect(page.locator('.doom-film-end-logo img')).toHaveAttribute('src', '/home/ryad-industries.webp');
  await expect(page.locator('.doom-film-caption').getByRole('button', { name: 'Intro Doom Solutions', exact: true })).toBeVisible();

  const roboticsUrl = page.url();
  const introContext = await browser.newContext({ viewport: page.viewportSize() ?? { width: 1280, height: 720 } });
  const introPage = await introContext.newPage();
  await introPage.goto(roboticsUrl);
  await expect(introPage.getByRole('dialog')).toBeVisible();
  const box = await introPage.getByRole('dialog').boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0 });
  expect(box?.width).toBe(introPage.viewportSize()?.width);
  expect(box?.height).toBe(introPage.viewportSize()?.height);
  await expect(introPage.locator('.doom-intro-stage')).toBeVisible();
  await introContext.close();
});
