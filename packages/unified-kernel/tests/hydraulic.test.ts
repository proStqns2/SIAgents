import { describe, expect, it } from 'vitest';
import { hydraulicFrictionFactor, solveHydraulicPipe } from '../src/engineering/hydraulic';
import { HydraulicPipeRequestSchema } from '../src/schemas/hydraulic';

const water = {
  density: 998,
  kinematicViscosity: 1e-6,
  pumpEfficiency: 0.65,
} as const;

describe('solveur hydraulique deterministic', () => {
  it('applique la continuité sur deux diamètres', () => {
    const wide = solveHydraulicPipe({ ...water, flowRate: 0.010, diameter: 0.100, length: 2 });
    const narrow = solveHydraulicPipe({ ...water, flowRate: 0.010, diameter: 0.050, length: 2 });
    expect(wide.derived.velocity).toBeCloseTo(1.2732, 3);
    expect(narrow.derived.velocity).toBeCloseTo(5.0930, 3);
    expect(narrow.derived.velocity / wide.derived.velocity).toBeCloseTo(4, 10);
    expect(wide.checks.continuityError).toBeLessThan(1e-12);
  });

  it('retrouve le cas de référence Darcy–Weisbach et la puissance pompe', () => {
    const result = solveHydraulicPipe({
      ...water,
      flowRate: 0.020,
      diameter: 0.125,
      length: 500,
      roughness: 0.00015,
      minorLossCoefficient: 5,
      staticHead: 10,
    });
    expect(result.derived.velocity).toBeCloseTo(1.6297, 3);
    expect(result.derived.reynolds).toBeCloseTo(203_718, -1);
    expect(result.derived.frictionFactor).toBeCloseTo(0.0219, 4);
    expect(result.derived.frictionHeadLoss).toBeCloseTo(11.87, 2);
    expect(result.derived.minorHeadLoss).toBeCloseTo(0.68, 2);
    expect(result.derived.pumpHead).toBeCloseTo(22.55, 2);
    expect(result.derived.electricPower).toBeCloseTo(6_793, -1);
    expect(result.warnings).not.toContain('high_velocity');
  });

  it('retrouve Hagen–Poiseuille en régime laminaire', () => {
    const flowRate = 2e-5;
    const diameter = 0.025;
    const length = 10;
    const result = solveHydraulicPipe({ ...water, flowRate, diameter, length });
    const expected = 128 * water.kinematicViscosity * length * flowRate
      / (Math.PI * 9.81 * diameter ** 4);
    expect(result.derived.flowRegime).toBe('laminar');
    expect(result.derived.frictionFactor).toBeCloseTo(64 / result.derived.reynolds, 12);
    expect(result.derived.totalHeadLoss).toBeCloseTo(expected, 10);
  });

  it('gère le débit nul sans produire de NaN', () => {
    const result = solveHydraulicPipe({ ...water, flowRate: 0, diameter: 0.1, length: 100 });
    expect(result.derived.flowRegime).toBe('zero');
    expect(result.derived.frictionFactor).toBe(0);
    expect(result.derived.totalHeadLoss).toBe(0);
    expect(result.derived.electricPower).toBe(0);
    expect(result.checks.allFinite).toBe(true);
    expect(result.warnings).toContain('zero_flow');
  });

  it('signale la transition et la vitesse excessive', () => {
    const result = solveHydraulicPipe({
      ...water,
      flowRate: 0.0000589,
      diameter: 0.025,
      length: 1,
      maxVelocity: 0.01,
    });
    expect(result.derived.flowRegime).toBe('transition');
    expect(result.warnings).toEqual(expect.arrayContaining(['transition_regime', 'high_velocity']));
  });

  it('valide les entrées et reste cohérent aux bornes de régime', () => {
    expect(HydraulicPipeRequestSchema.safeParse({ flowRate: -1, diameter: 0.1 }).success).toBe(false);
    expect(HydraulicPipeRequestSchema.safeParse({ flowRate: 0.01, diameter: 0 }).success).toBe(false);
    expect(hydraulicFrictionFactor(2_000, 0.001)).toBeCloseTo(0.032, 12);
    expect(hydraulicFrictionFactor(4_000, 0.001)).toBeCloseTo(hydraulicFrictionFactor(4_000.0001, 0.001), 8);
  });
});
