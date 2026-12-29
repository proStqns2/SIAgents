import { describe, expect, it } from 'vitest';
import type { ElectronicsBlueprint } from '@nexus-cad/unified-kernel';
import { ElectronicsSolverError, solveElectronics, solveTheveninNorton } from '../src/mna';

function blueprint(components: ElectronicsBlueprint['components'], analysisType: 'dc' | 'ac' = 'dc'): ElectronicsBlueprint {
  const nodeIds = new Set<string>(['0']);
  for (const component of components) {
    nodeIds.add(component.nodeA);
    nodeIds.add(component.nodeB);
  }
  return {
    nodes: [...nodeIds].map((id) => ({ id })),
    components,
    probes: [],
    analysisType,
  };
}

describe('solveur MNA', () => {
  it('calcule un diviseur source-résistance DC', () => {
    const result = solveElectronics(blueprint([
      { id: 'V1', kind: 'V_DC', nodeA: '1', nodeB: '0', value: 10, unit: 'V' },
      { id: 'R1', kind: 'R', nodeA: '1', nodeB: '0', value: 1000, unit: 'ohm' },
    ]));
    expect(result.nodeVoltages['1']?.re).toBeCloseTo(10, 8);
    expect(result.branchCurrents.R1?.re).toBeCloseTo(0.01, 8);
    expect(result.componentPowers.R1?.P).toBeCloseTo(0.1, 8);
    expect(result.componentPowers.R1?.Q).toBeCloseTo(0, 8);
  });

  it('calcule une source de courant avec convention documentée', () => {
    const result = solveElectronics(blueprint([
      { id: 'I1', kind: 'I_DC', nodeA: '0', nodeB: '1', value: 0.01, unit: 'A' },
      { id: 'R1', kind: 'R', nodeA: '1', nodeB: '0', value: 1000, unit: 'ohm' },
    ]));
    expect(result.nodeVoltages['1']?.re).toBeCloseTo(10, 8);
    expect(result.branchCurrents.R1?.re).toBeCloseTo(0.01, 8);
  });

  it('calcule la réponse AC d’un circuit RC au pulsation de coupure', () => {
    const resistance = 1000;
    const capacitance = 0.000001;
    const frequency = 1 / (2 * Math.PI * resistance * capacitance);
    const result = solveElectronics(blueprint([
      { id: 'V1', kind: 'V_AC', nodeA: '1', nodeB: '0', value: 1, unit: 'V' },
      { id: 'R1', kind: 'R', nodeA: '1', nodeB: '2', value: resistance, unit: 'ohm' },
      { id: 'C1', kind: 'C', nodeA: '2', nodeB: '0', value: capacitance, unit: 'F' },
    ], 'ac'), { frequencyHz: frequency });
    const output = result.nodeVoltages['2'];
    expect(output).toBeDefined();
    expect(Math.hypot(output?.re ?? 0, output?.im ?? 0)).toBeCloseTo(1 / Math.SQRT2, 6);
    expect(Math.atan2(output?.im ?? 0, output?.re ?? 0)).toBeCloseTo(-Math.PI / 4, 6);
  });

  it('calcule Thévenin et Norton par désactivation des sources', () => {
    const circuit = {
      ...blueprint([
        { id: 'V1', kind: 'V_DC', nodeA: '1', nodeB: '0', value: 10, unit: 'V' },
        { id: 'R1', kind: 'R', nodeA: '1', nodeB: '2', value: 1000, unit: 'ohm' },
      ]),
      probes: [{ id: 'P1', nodeA: '2', nodeB: '0', kind: 'voltage' as const }],
    };
    const result = solveTheveninNorton(circuit, 'P1');
    expect(result.Vth.re).toBeCloseTo(10, 8);
    expect(result.Rth.re).toBeCloseTo(1000, 6);
    expect(result.IN?.re).toBeCloseTo(0.01, 8);
    expect(result.steps.deactivatedSources).toEqual(['V1']);
  });

  it('refuse une matrice singulière et demande les options du transitoire', () => {
    expect(() => solveElectronics(blueprint([
      { id: 'R1', kind: 'R', nodeA: '1', nodeB: '2', value: 1000, unit: 'ohm' },
    ]))).toThrowError(ElectronicsSolverError);
    const emptyGrounded = { ...blueprint([]), nodes: [{ id: '0' }] };
    expect(() => solveElectronics(emptyGrounded)).not.toThrow();
    const transient = { ...blueprint([]), analysisType: 'transient' as const };
    expect(() => solveElectronics(transient)).toThrowError(/solveTransientElectronics/);
  });
});
