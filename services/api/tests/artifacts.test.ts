import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import { buildEngineeringArtifacts } from '../src/engineering/artifacts';
import { buildCadArtifactsIsolated } from '../src/engineering/cad-worker';

const blueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'cad3d',
  title: 'Cube de validation',
  units: 'mm',
  assumptions: [],
  cad3d: {
    codeLang: 'jscad',
    sourceCode: 'function main(params) { return cuboid({ size: [params.width, params.height, params.depth] }); }',
    parameters: [
      { name: 'width', label: 'Largeur', default: 2, min: 0.1, max: 10, unit: 'mm' },
      { name: 'height', label: 'Hauteur', default: 2, unit: 'mm' },
      { name: 'depth', label: 'Profondeur', default: 2, unit: 'mm' },
    ],
    material: { albedo: '#4ea1ff', metalness: 0.2, roughness: 0.4, density: 7800 },
  },
} as const;

describe('pipeline prompt → blueprint → artefacts', () => {
  it('produit de vrais exports CAD, SVG et PNG avec empreintes', async () => {
    const result = await buildEngineeringArtifacts({
      blueprint,
      formats: ['stl', 'obj', 'glb', 'jscad', 'svg', 'png'],
      hitlConfirmed: true,
    });
    expect(result.triangleCount).toBe(12);
    expect(result.artifacts.map((item) => item.format)).toEqual(['stl', 'obj', 'glb', 'jscad', 'svg', 'png']);
    expect(result.hitl).toEqual({ required: true, status: 'accepted' });
    for (const item of result.artifacts) {
      const bytes = Buffer.from(item.dataBase64, 'base64');
      expect(item.byteSize).toBeGreaterThan(0);
      expect(item.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(bytes.byteLength).toBe(item.byteSize);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.sha256);
    }
    const pngBytes = Buffer.from(result.artifacts.find((item) => item.format === 'png')!.dataBase64, 'base64');
    expect([...pngBytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const metadata = await sharp(pngBytes).metadata();
    expect(metadata).toMatchObject({ width: 768, height: 768, format: 'png' });
    const { data: pixels } = await sharp(pngBytes).raw().toBuffer({ resolveWithObject: true });
    expect(new Set(pixels).size).toBeGreaterThan(1);
    const svg = result.artifacts.find((item) => item.format === 'svg');
    expect(Buffer.from(svg!.dataBase64, 'base64').toString('utf8')).toContain('<polygon');
    const glb = result.artifacts.find((item) => item.format === 'glb');
    expect(Buffer.from(glb!.dataBase64, 'base64').subarray(0, 4).toString('ascii')).toBe('glTF');
  });

  it('applique les paramètres après confirmation', async () => {
    const result = await buildEngineeringArtifacts({
      blueprint,
      formats: ['stl'],
      parameterValues: { width: 4 },
      hitlConfirmed: true,
    });
    expect(result.parameters.width).toBe(4);
    expect(result.bounds?.max[0]).toBe(2);
  });

  it('refuse la construction sans confirmation HITL', async () => {
    await expect(buildEngineeringArtifacts({ blueprint, formats: ['stl'], hitlConfirmed: false })).rejects.toMatchObject({
      status: 422,
      code: 'ENGINEERING_ARTIFACT_REQUEST_INVALID',
    });
  });

  it('termine le worker CAD qui dépasse son timeout matériel', async () => {
    await expect(buildCadArtifactsIsolated({
      blueprint: blueprint.cad3d as unknown as CadBlueprint,
    }, ['stl'], 1)).rejects.toMatchObject({ code: 'CAD_TIMEOUT' });
  });

  it('refuse le code non sûr avant toute exportation', async () => {
    const unsafe = {
      ...blueprint,
      cad3d: { ...blueprint.cad3d, sourceCode: 'function main() { return fetch("https://invalid.test"); }' },
    };
    await expect(buildEngineeringArtifacts({ blueprint: unsafe, formats: ['stl'], hitlConfirmed: true })).rejects.toMatchObject({
      status: 422,
      code: 'UNSAFE_SOURCE',
    });
  });
});
