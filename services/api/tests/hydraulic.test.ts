import { describe, expect, it } from 'vitest';
import { hydraulicPipe } from '../src/engineering/hydraulic';

describe('route hydraulique serveur', () => {
  it('retourne un résultat Zod complet en unités SI', () => {
    const result = hydraulicPipe({
      flowRate: 0.02,
      diameter: 0.125,
      length: 500,
      roughness: 0.00015,
      minorLossCoefficient: 5,
      staticHead: 10,
    });
    expect(result.schemaVersion).toBe('nexus.hydraulic-pipe/v1');
    expect(result.derived.pumpHead).toBeCloseTo(22.55, 2);
    expect(result.inputs.density).toBe(998);
    expect(result.checks.allFinite).toBe(true);
  });

  it('renvoie une erreur 422 avec les issues Zod', () => {
    expect(() => hydraulicPipe({ flowRate: -1, diameter: 0 })).toThrowError(
      expect.objectContaining({
        status: 422,
        code: 'HYDRAULIC_REQUEST_INVALID',
        details: expect.objectContaining({ issues: expect.arrayContaining([
          expect.objectContaining({ path: 'flowRate' }),
          expect.objectContaining({ path: 'diameter' }),
        ]) }),
      }),
    );
  });
});
