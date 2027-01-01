import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import { buildCadArtifacts, executeCad, geometryToBufferGeometry } from '../src/cad';

const source = `function main(params) {
  return cuboid({ size: [params.width, params.height, params.depth] });
}`;

function blueprint(): CadBlueprint {
  return {
    codeLang: 'jscad',
    sourceCode: source,
    parameters: [
      { name: 'width', label: 'Largeur', default: 2, min: 0.1, max: 10, unit: 'mm' },
      { name: 'height', label: 'Hauteur', default: 2, unit: 'mm' },
      { name: 'depth', label: 'Profondeur', default: 2, unit: 'mm' },
    ],
    material: { albedo: '#4ea1ff', metalness: 0.2, roughness: 0.4, density: 7800 },
  };
}

class TestFileReader {
  result: ArrayBuffer | string | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
  }
  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`;
      this.onloadend?.();
    });
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('exécution JSCAD réelle', () => {
  it('exécute main(params) et calcule le maillage du cube', () => {
    const result = executeCad({ blueprint: blueprint() });
    expect(result.geometry.polygons.length).toBeGreaterThan(0);
    expect(result.parameters.width).toBe(2);
    const mesh = geometryToBufferGeometry(result.geometry);
    expect(mesh.index?.count).toBe(36);
    expect(mesh.boundingBox?.min.toArray()).toEqual([-1, -1, -1]);
    expect(mesh.boundingBox?.max.toArray()).toEqual([1, 1, 1]);
    mesh.dispose();
  });

  it('exécute le source JSCAD namespace exact renvoyé par Make', () => {
    const makeSource = `const { cuboid, cylinder } = jscad.primitives;
const { translate, subtract } = jscad.booleans;

function main(params) {
  const width = 80; const length = 60; const thickness = 5; const holeRadius = 4;
  const base = cuboid({ size: [width, length, thickness] });
  const hole1 = translate([-20, 0, -thickness], cylinder({ radius: holeRadius, height: thickness * 3 }));
  const hole2 = translate([20, 0, -thickness], cylinder({ radius: holeRadius, height: thickness * 3 }));
  return subtract(base, [hole1, hole2]);
}`;
    const result = executeCad({ blueprint: { ...blueprint(), sourceCode: makeSource, parameters: [] } });
    const mesh = geometryToBufferGeometry(result.geometry);
    expect(result.geometry.polygons.length).toBeGreaterThan(0);
    expect(mesh.boundingBox?.min.toArray()).toEqual([-40, -30, -2.5]);
    expect(mesh.boundingBox?.max.toArray()).toEqual([40, 30, 2.5]);
    mesh.dispose();
  });

  it('refuse les accès jscad et déstructurations hors du sous-ensemble validé', () => {
    const invalidSources = [
      `const { cuboid: other } = jscad.primitives;\nfunction main() { return cuboid({ size: [1, 1, 1] }); }`,
      `const { __proto__ } = jscad.primitives;\nfunction main() { return cuboid({ size: [1, 1, 1] }); }`,
      `const { cuboid } = jscad.primitives;\nfunction main() { return jscad['primitives']; }`,
      `const { cuboid } = jscad.primitives;\nfunction main() { return jscad.constructor; }`,
    ];
    for (const sourceCode of invalidSources) {
      expect(() => executeCad({ blueprint: { ...blueprint(), sourceCode } })).toThrowError(/UNSAFE_SOURCE/);
    }
  });

  it('applique les overrides sans modifier les valeurs par défaut', () => {
    const result = executeCad({ blueprint: blueprint(), parameterValues: { width: 4 } });
    expect(result.parameters.width).toBe(4);
    expect(result.parameters.height).toBe(2);
  });

  it('refuse un accès réseau et une géométrie absente', () => {
    expect(() => executeCad({ blueprint: { ...blueprint(), sourceCode: 'function main() { return fetch("x"); }' } })).toThrow(/UNSAFE|accès/);
    expect(() => executeCad({ blueprint: { ...blueprint(), sourceCode: 'function main() { return null; }' } })).toThrow(/géométrie/);
  });

  it('exporte STL, OBJ, JSCAD et GLB depuis la géométrie réelle', async () => {
    vi.stubGlobal('FileReader', TestFileReader);
    const result = await buildCadArtifacts({ blueprint: blueprint() }, ['stl', 'obj', 'jscad', 'glb']);
    expect(result.triangleCount).toBe(12);
    expect(result.artifacts.map((artifact) => artifact.format)).toEqual(['stl', 'obj', 'jscad', 'glb']);
    const obj = result.artifacts.find((artifact) => artifact.format === 'obj');
    expect(obj?.data).toContain('v ');
    const jscad = result.artifacts.find((artifact) => artifact.format === 'jscad');
    expect(jscad?.data).toBe(source);
    const glb = result.artifacts.find((artifact) => artifact.format === 'glb');
    expect(glb?.data).toBeInstanceOf(ArrayBuffer);
    expect(new DataView(glb?.data as ArrayBuffer).getUint32(0, true)).toBe(0x46546c67);
  });

  it('accepte un helper déterministe et les paramètres typés', () => {
    const helperSource = `function dimensions(width, height, depth) {
  return [Math.max(0.1, width), height, depth];
}
function main(params) {
  const size = dimensions(params.width, params.height, params.depth);
  return cuboid({ size: size });
}`;
    const result = executeCad({ blueprint: { ...blueprint(), sourceCode: helperSource } });
    expect(result.geometry.polygons.length).toBeGreaterThan(0);
    expect(result.parameters.width).toBe(2);
  });

  it('refuse les contournements de la politique AST', () => {
    const attacks = [
      `function main() { return Object['constr' + 'uctor']('return globalThis')(); }`,
      `function main() { return global\\u0054his; }`,
      `function main() { return Math['random'](); }`,
      `function main() { return this; }`,
      `function main() { return new Function('return 1')(); }`,
      `function main(params) { return params['constructor']; }`,
      `function main() { return import('x'); }`,
      `function main() { return cuboid({ size: [1, 2, 3], ['__proto__']: {} }); }`,
    ];
    for (const sourceCode of attacks) {
      expect(() => executeCad({ blueprint: { ...blueprint(), sourceCode } })).toThrowError(/UNSAFE_SOURCE/);
    }
  });
});
