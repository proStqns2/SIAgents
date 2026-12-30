import { expect, test } from '@playwright/test';

const importedBlueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'cad3d',
  title: 'Blueprint importé pour le test',
  units: 'mm',
  assumptions: ['Dimensions fournies par le test.'],
  cad3d: {
    codeLang: 'jscad',
    sourceCode: 'function main(params) { return cuboid({ size: [20, 10, 5] }); }',
    parameters: [],
    material: { albedo: '#4ea1ff', metalness: 0.2, roughness: 0.4, density: 7800 },
  },
};

test('atelier vierge, import HITL, CAD réel et export', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/studio/engineering');
  await expect(page.getByText('Votre espace est vide', { exact: true })).toBeVisible();
  await expect(page.locator('.cad-canvas')).toHaveCount(0);

  await page.locator('#engineering-import').fill('{invalid');
  await page.getByRole('button', { name: 'Importer le JSON', exact: true }).click();
  await expect(page.locator('.console')).toContainText('JSON invalide');
  await expect(page.getByText('Votre espace est vide', { exact: true })).toBeVisible();

  await page.locator('#engineering-import').fill(JSON.stringify(importedBlueprint));
  await page.getByRole('button', { name: 'Importer le JSON', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Diff proposé', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Inspecter JSON', exact: true }).click();
  await expect(page.locator('.hitl-panel .json-view')).toContainText('Blueprint importé pour le test');
  await page.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Blueprint importé pour le test', exact: true })).toBeVisible();
  try {
    await expect(page.locator('.cad-canvas canvas')).toBeVisible({ timeout: 15_000 });
  } catch (error) {
    const cadStatus = await page.locator('.cad-status').allTextContents();
    const details = error instanceof Error ? error.message : String(error);
    throw new Error(`État au moment de l’échec : ${cadStatus.join(' | ') || 'aucun'} · Erreurs navigateur : ${errors.join(' | ') || 'aucune'}\n${details}`);
  }
  await expect(page.locator('.cad-status').filter({ hasText: 'exports prêts' })).toBeVisible({ timeout: 15_000 });

  for (const format of ['STL', 'OBJ', 'GLB', 'JSCAD']) {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: `Exporter ${format}`, exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`nexuscad.${format.toLowerCase()}`);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  expect(errors).toEqual([]);
});

const mechanicalBlueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'mechanical',
  title: 'Mécanisme importé pour le test',
  units: 'mm',
  assumptions: [],
  mechanical: {
    frame: { origin: [0, 0, 0], xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1] },
    equivalenceClasses: [
      { id: 'ground', name: 'Bâti', color: '#808080', isGround: true },
      { id: 'moving', name: 'Mobile', color: '#4ea1ff', isGround: false },
    ],
    solids: [
      { id: 'base', name: 'Base', equivalenceClassId: 'ground' },
      { id: 'arm', name: 'Bras', equivalenceClassId: 'moving' },
    ],
    links: [{ id: 'pivot1', type: 'pivot', point: [0, 0, 0], axis: [0, 0, 1], solidA: 'base', solidB: 'arm', dof: 1 }],
  },
};

const electronicsBlueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'electronics',
  title: 'Netlist importée pour le test',
  units: 'SI',
  assumptions: [],
  electronics: {
    nodes: [{ id: '0' }, { id: 'n1' }],
    components: [
      { id: 'source', kind: 'V_DC', nodeA: 'n1', nodeB: '0', value: 10, unit: 'V' },
      { id: 'load', kind: 'R', nodeA: 'n1', nodeB: '0', value: 1000, unit: 'ohm' },
    ],
    probes: [{ id: 'voltage', kind: 'voltage', nodeA: 'n1', nodeB: '0' }],
    analysisType: 'dc',
  },
};

const transientBlueprint = {
  ...electronicsBlueprint,
  title: 'Netlist transitoire importée pour le test',
  electronics: {
    nodes: [{ id: '0' }, { id: 'n1' }, { id: 'n2' }],
    components: [
      { id: 'source', kind: 'V_DC', nodeA: 'n1', nodeB: '0', value: 10, unit: 'V' },
      { id: 'resistor', kind: 'R', nodeA: 'n1', nodeB: 'n2', value: 1000, unit: 'ohm' },
      { id: 'state', kind: 'C', nodeA: 'n2', nodeB: '0', value: 0.000001, unit: 'F' },
    ],
    probes: [],
    analysisType: 'transient',
  },
};

test('rendu mécanique et analyse SVD/Grübler du modèle actif', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/studio/engineering');
  await page.locator('#engineering-import').fill(JSON.stringify(mechanicalBlueprint));
  await page.getByRole('button', { name: 'Importer le JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(page.locator('.mechanical-drawing svg')).toBeVisible();
  await page.getByRole('button', { name: 'Calculer SVD / Grübler', exact: true }).click();
  await expect(page.locator('.analysis-output')).toContainText('"method": "svd"');
  await expect(page.locator('.analysis-output')).toContainText('"grubler"');
  expect(errors).toEqual([]);
});

test('résolution MNA DC d’une netlist importée', async ({ page }) => {
  await page.goto('/studio/engineering');
  await page.locator('#engineering-import').fill(JSON.stringify(electronicsBlueprint));
  await page.getByRole('button', { name: 'Importer le JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Accepter', exact: true }).click();
  await page.getByRole('button', { name: 'Calculer DC', exact: true }).click();
  await expect(page.locator('.analysis-output')).toContainText('"n1"');
  await expect(page.locator('.analysis-output')).toContainText('"re": 10');
});

test('prompt vide et JSON invalide ne créent aucun fallback', async ({ page }) => {
  await page.goto('/studio/engineering');
  await page.getByRole('button', { name: 'Générer la 3D avec IA', exact: true }).click();
  await expect(page.locator('.console')).toContainText('Décrivez le problème');
  await expect(page.getByText('Votre espace est vide', { exact: true })).toBeVisible();
});

test('chat HF Texte vers 3D produit une proposition HITL sans application automatique', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  let sentProvider: string | undefined;
  let sentPrompt: string | undefined;
  const generatedBlueprint = { ...importedBlueprint, title: 'Support généré par le chat' };
  await page.route('**/api/ai/generate-engineering', async (route) => {
    const body = route.request().postDataJSON() as { provider?: string; prompt?: string };
    sentProvider = body.provider;
    sentPrompt = body.prompt;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ modelUsed: 'hf-text-3d-test', latencyMs: 12, blueprint: generatedBlueprint, attempts: 1 }),
    });
  });

  await page.goto('/studio/engineering');
  await page.locator('#engineering-provider').selectOption('huggingface');
  await page.locator('#engineering-prompt').fill('Crée un support aluminium avec quatre trous');
  await page.getByRole('button', { name: 'Générer la 3D avec IA', exact: true }).click();
  await expect(page.getByTestId('engineering-chat')).toContainText('Crée un support aluminium');
  await expect(page.getByTestId('engineering-chat')).toContainText('en attente de votre acceptation');
  await expect(page.locator('.hitl-panel')).toBeVisible();
  await expect(page.locator('.hitl-panel .cad-canvas')).toHaveCount(0);
  await expect(page.getByText('Votre espace est vide', { exact: true })).toBeVisible();
  expect(sentProvider).toBe('huggingface');
  expect(sentPrompt).toBe('Crée un support aluminium avec quatre trous');

  await page.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Support généré par le chat', exact: true })).toBeVisible();
  await expect(page.getByTestId('engineering-chat')).toContainText('accepté et appliqué');
  expect(errors).toEqual([]);
});

test('transitoire RC avec conditions initiales et document HITL synchronisé', async ({ page }) => {
  await page.goto('/studio/engineering');
  await page.locator('#engineering-import').fill(JSON.stringify(transientBlueprint));
  await page.getByRole('button', { name: 'Importer le JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(page.getByTestId('document-revision')).toHaveText('Document lié · révision 1');
  await page.locator('#transient-duration').fill('0.005');
  await page.locator('#transient-step').fill('0.005');
  await page.locator('#transient-initial').fill('{"capacitorVoltages":{"state":0}}');
  await page.getByRole('button', { name: 'Calculer transitoire', exact: true }).click();
  const output = await page.locator('.analysis-output').textContent();
  const result = JSON.parse(output ?? '{}') as {
    samples: Array<{ timeSeconds: number; nodeVoltages: Record<string, number> }>;
  };
  expect(result.samples.at(-1)?.timeSeconds).toBe(0.005);
  expect(result.samples.at(-1)?.nodeVoltages.n2).toBeCloseTo(9.93263, 3);
});

test('worker refuse une source dynamique sans géométrie de fallback', async ({ page }) => {
  const unsafeBlueprint = {
    ...importedBlueprint,
    title: 'Source dynamique refusée',
    cad3d: {
      ...importedBlueprint.cad3d,
      sourceCode: "function main() { return Object['constr' + 'uctor']('return globalThis')(); }",
    },
  };
  await page.goto('/studio/engineering');
  await page.locator('#engineering-import').fill(JSON.stringify(unsafeBlueprint));
  await page.getByRole('button', { name: 'Importer le JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(page.locator('.cad-status[role="alert"]')).toContainText('UNSAFE_SOURCE', { timeout: 15_000 });
  await expect(page.locator('.cad-canvas canvas')).toHaveCount(0);
});
