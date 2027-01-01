import { expect, test } from '@playwright/test';
import { stat } from 'node:fs/promises';

const generatedBlueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'cad3d',
  title: 'Support HF du catalogue Engines',
  units: 'mm',
  assumptions: ['Dimensions fournies par le test E2E.'],
  cad3d: {
    codeLang: 'jscad',
    sourceCode: 'function main(params) { return cuboid({ size: [20, 10, 5] }); }',
    parameters: [],
    material: { albedo: '#4ea1ff', metalness: 0.2, roughness: 0.4, density: 7800 },
  },
};

test('Engines HF impose le refus ou l’acceptation avant les exports JSCAD', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  let provider: string | undefined;
  await page.route('**/api/ai/generate-engineering', async (route) => {
    const body = route.request().postDataJSON() as { provider?: string };
    provider = body.provider;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ modelUsed: 'hf-catalog-test', latencyMs: 12, blueprint: generatedBlueprint, attempts: 1 }),
    });
  });

  await page.goto('/engines');
  await page.getByRole('button', { name: 'Créer en Texte → 3D', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Ce scénario teste explicitement le fournisseur HF ; Arena est le défaut produit.
  await dialog.locator('#engine-ai-provider').selectOption('huggingface');
  await dialog.locator('#engine-hf-prompt').fill('Crée un support aluminium avec quatre trous');
  await dialog.getByRole('button', { name: 'Générer le blueprint', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Relire la proposition', exact: true })).toBeVisible();
  await expect(dialog.getByTestId('engine-hf-execution')).toHaveCount(0);
  await expect(dialog.locator('.cad-canvas')).toHaveCount(0);
  expect(provider).toBe('huggingface');

  await dialog.getByRole('button', { name: 'Refuser la proposition', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'En attente d’un brief', exact: true })).toBeVisible();
  await expect(dialog.getByTestId('engine-hf-execution')).toHaveCount(0);
  await expect(dialog.locator('.cad-canvas')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Générer le blueprint', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Relire la proposition', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Valider et exécuter', exact: true }).click();
  await expect(dialog.getByTestId('engine-hf-execution')).toBeVisible();
  await expect(dialog.locator('.engine-hf-execution .cad-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.locator('.engine-hf-execution .cad-status').filter({ hasText: 'exports prêts' })).toBeVisible({ timeout: 15_000 });

  for (const format of ['STL', 'OBJ', 'GLB', 'JSCAD']) {
    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: `Exporter ${format}`, exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`nexuscad.${format.toLowerCase()}`);
    const path = await download.path();
    if (!path) throw new Error(`Aucun fichier téléchargé pour ${format}`);
    expect((await stat(path)).size).toBeGreaterThan(0);
  }
  expect(errors).toEqual([]);
});

test('Doom Solutions relie chaque environnement à sa page dédiée', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  // La première visite affiche volontairement une intro modale ; ce scénario
  // teste la navigation des environnements, pas la lecture du teaser.
  await page.addInitScript(() => window.sessionStorage.setItem('ryad.doom-solutions.intro.v1', 'seen'));
  await page.goto('/robotics');
  const environments = page.locator('#doom-environments');
  await expect(environments).toBeVisible();
  await expect(environments.locator('.doom-environment-card')).toHaveCount(3);

  for (const [environment, name, route] of [
    ['blender', 'Blender', '/engines/blender'],
    ['godot', 'Godot', '/engines/godot'],
    ['unreal', 'Unreal Engine', '/engines/unreal'],
  ] as const) {
    await environments.locator(`[data-environment="${environment}"]`).click();
    await expect(page).toHaveURL(route);
    await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Doom Solutions', exact: true }).click();
    await expect(page).toHaveURL('/robotics');
    await expect(environments).toBeVisible();
  }

  await page.goto('/doom-solutions');
  await expect(page.locator('#doom-environments')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  expect(errors).toEqual([]);
});

test('la configuration runtime est persistée sans annoncer une connexion', async ({ page }) => {
  await page.goto('/engines/godot');
  await page.getByRole('button', { name: 'Runtime', exact: true }).click();
  let dialog = page.getByRole('dialog');
  const url = 'https://runtime.example.test/godot/index.html';
  await dialog.locator('input').fill(url);
  await dialog.getByRole('button', { name: 'Enregistrer la configuration', exact: true }).click();
  await expect(dialog.locator('.engine-modal-success')).toContainText('Configuration enregistrée localement');
  await expect(dialog.locator('.engine-modal-success')).toContainText('Aucun runtime n’est prétendument connecté');
  expect(await page.evaluate(() => window.localStorage.getItem('nexus.engine-runtime.godot.v1'))).toBe(url);

  await dialog.getByRole('button', { name: 'Fermer la modale', exact: true }).click();
  await page.getByRole('button', { name: 'Runtime', exact: true }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.locator('input')).toHaveValue(url);
});
