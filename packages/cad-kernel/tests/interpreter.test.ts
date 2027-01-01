import { describe, expect, it, vi } from 'vitest';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import { executeCad, geometryToBufferGeometry } from '../src/cad';

function blueprint(sourceCode: string): CadBlueprint {
  return {
    codeLang: 'jscad',
    sourceCode,
    parameters: [{ name: 'width', label: 'Largeur', default: 2, min: 0.1, max: 100, unit: 'mm' }],
    material: { albedo: '#4ea1ff', metalness: 0.2, roughness: 0.4, density: 7800 },
  };
}

describe('interpréteur JSCAD borné', () => {
  it('évalue les boucles, conditions et helpers sans eval', () => {
    const source = `
      function main(params) {
        let total = 0;
        for (let i = 0; i < 3; i += 1) {
          if (i === 1) { continue; }
          total += i;
        }
        let j = 0;
        while (j < 2) { total += 2; j += 1; }
        do { total += 4; j -= 1; } while (j > 0);
        return cuboid({ size: [params.width + total, 2, 2] });
      }
    `;
    const result = executeCad({ blueprint: blueprint(source) });
    const mesh = geometryToBufferGeometry(result.geometry);
    expect(mesh.boundingBox?.max.x).toBeCloseTo(8, 10);
    mesh.dispose();
  });

  it('respecte break dans une boucle', () => {
    const source = `
      function main(params) {
        let total = 0;
        for (let i = 0; i < 5; i += 1) {
          if (i === 4) { break; }
          total += i;
        }
        return cuboid({ size: [params.width + total, 2, 2] });
      }
    `;
    const result = executeCad({ blueprint: blueprint(source) });
    const mesh = geometryToBufferGeometry(result.geometry);
    expect(mesh.boundingBox?.max.x).toBeCloseTo(4, 10);
    mesh.dispose();
  });

  it('bloque une récursion infinie par la profondeur maximale', () => {
    const source = `
      function recurse(value) {
        if (value <= 0) { return 1; }
        return value * recurse(value - 1);
      }
      function main(params) {
        return cuboid({ size: [recurse(100), 1, 1] });
      }
    `;
    expect(() => executeCad({ blueprint: blueprint(source) })).toThrowError(
      expect.objectContaining({ code: 'JSCAD_EXECUTION_LIMIT' }),
    );
  });

  it('bloque aussi une exécution qui dépasse le budget temporel', () => {
    const source = `
      function main(params) {
        let value = 0;
        while (true) { value += 1; }
        return cuboid({ size: [value, 1, 1] });
      }
    `;
    const now = vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValue(10_000);
    try {
      expect(() => executeCad({
        blueprint: blueprint(source),
        execution: { limits: { maxExecutionMs: 1, maxLoopIterations: 100 } },
      })).toThrowError(expect.objectContaining({ code: 'JSCAD_EXECUTION_LIMIT' }));
    } finally {
      now.mockRestore();
    }
  });

  it('bloque une boucle infinie avec un budget court', () => {
    const source = `
      function main(params) {
        let value = 0;
        while (true) { value += 1; }
        return cuboid({ size: [value, 1, 1] });
      }
    `;
    expect(() => executeCad({
      blueprint: blueprint(source),
      execution: { limits: { maxSteps: 100, maxLoopIterations: 5 } },
    })).toThrowError(expect.objectContaining({ code: 'JSCAD_EXECUTION_LIMIT' }));
  });
});
