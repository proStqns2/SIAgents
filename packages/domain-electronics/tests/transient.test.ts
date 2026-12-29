import { describe, expect, it } from 'vitest';
import type { ElectronicsBlueprint } from '@nexus-cad/unified-kernel';
import { solveTransientElectronics } from '../src/transient';

function blueprint(kind: 'C' | 'L'): ElectronicsBlueprint {
  const passive = kind === 'C'
    ? { id: 'state', kind: 'C' as const, nodeA: 'n2', nodeB: '0', value: 1e-6, unit: 'F' }
    : { id: 'state', kind: 'L' as const, nodeA: 'n2', nodeB: '0', value: 0.1, unit: 'H' };
  return {
    nodes: [{ id: '0' }, { id: 'n1' }, { id: 'n2' }],
    analysisType: 'transient',
    components: [
      { id: 'source', kind: 'V_DC', nodeA: 'n1', nodeB: '0', value: 10, unit: 'V' },
      { id: 'resistor', kind: 'R', nodeA: 'n1', nodeB: 'n2', value: 1000, unit: 'ohm' },
      passive,
    ],
    probes: [],
  };
}

function expectClose(actual: number | undefined, expected: number, tolerance = 1e-5): void {
  expect(actual).toBeDefined();
  expect(Math.abs((actual ?? Number.NaN) - expected)).toBeLessThanOrEqual(tolerance);
}

describe('transitoire trapézoïdal', () => {
  it('intègre une charge RC avec condition initiale explicite', () => {
    const result = solveTransientElectronics(blueprint('C'), {
      durationSeconds: 0.002,
      timeStepSeconds: 0.001,
      initialConditions: { capacitorVoltages: { state: 0 } },
    });
    expect(result.samples).toHaveLength(3);
    expect(result.samples[0]?.nodeVoltages.n2).toBe(0);
    expect(result.samples.at(-1)?.nodeVoltages.n2).toBeGreaterThan(0);
    expect(result.samples.at(-1)?.nodeVoltages.n2).toBeLessThan(10);
    expect(result.verification).toBe('Non vérifié');
  });

  it('intègre une bobine sans inventer son courant initial', () => {
    const result = solveTransientElectronics(blueprint('L'), {
      durationSeconds: 0.00001,
      timeStepSeconds: 0.00001,
      initialConditions: { inductorCurrents: { state: 0 } },
    });
    expect(result.samples.at(-1)?.branchCurrents.state).toBeGreaterThan(0);
    expect(result.samples.at(-1)?.branchCurrents.state).toBeLessThan(0.01);
  });

  it('refuse une condition initiale absente', () => {
    expect(() => solveTransientElectronics(blueprint('C'), {
      durationSeconds: 0.001,
      timeStepSeconds: 0.001,
      initialConditions: {},
    })).toThrow(/Condensateur state/);
  });

  it('correspond à la solution analytique RC même avec un grand pas', () => {
    const duration = 0.005;
    const result = solveTransientElectronics(blueprint('C'), {
      durationSeconds: duration,
      timeStepSeconds: duration,
      initialConditions: { capacitorVoltages: { state: 0 } },
    });
    const expected = 10 * (1 - Math.exp(-duration / (1000 * 1e-6)));
    expectClose(result.samples.at(-1)?.nodeVoltages.n2, expected, 2e-5);
    expect(result.samples.at(-1)?.nodeVoltages.n2).toBeLessThan(10);
  });

  it('correspond à la solution analytique RL avec un grand pas', () => {
    const duration = 0.0002;
    const result = solveTransientElectronics(blueprint('L'), {
      durationSeconds: duration,
      timeStepSeconds: duration,
      initialConditions: { inductorCurrents: { state: 0 } },
    });
    const expected = 0.01 * (1 - Math.exp(-1000 * duration / 0.1));
    expectClose(result.samples.at(-1)?.branchCurrents.state, expected, 2e-5);
    expect(result.samples.at(-1)?.branchCurrents.state).toBeLessThan(0.01);
  });

  it('respecte une tension initiale de condensateur non nulle', () => {
    const result = solveTransientElectronics(blueprint('C'), {
      durationSeconds: 0.001,
      timeStepSeconds: 0.001,
      initialConditions: { capacitorVoltages: { state: 2 } },
    });
    expect(result.samples[0]?.nodeVoltages.n2).toBe(2);
    expectClose(result.samples[0]?.branchCurrents.state, 0.008);
    const expected = 10 + (2 - 10) * Math.exp(-1);
    expectClose(result.samples.at(-1)?.nodeVoltages.n2, expected, 2e-5);
  });

  it('respecte un courant initial de bobine non nul', () => {
    const result = solveTransientElectronics(blueprint('L'), {
      durationSeconds: 0.0001,
      timeStepSeconds: 0.0001,
      initialConditions: { inductorCurrents: { state: 0.002 } },
    });
    expect(result.samples[0]?.branchCurrents.state).toBe(0.002);
    expectClose(result.samples[0]?.nodeVoltages.n2, 8);
    const expected = 0.01 + (0.002 - 0.01) * Math.exp(-1);
    expectClose(result.samples.at(-1)?.branchCurrents.state, expected, 2e-5);
  });

  it('conserve un dernier pas partiel sans changer les instants demandés', () => {
    const result = solveTransientElectronics(blueprint('C'), {
      durationSeconds: 0.0025,
      timeStepSeconds: 0.001,
      initialConditions: { capacitorVoltages: { state: 0 } },
    });
    expect(result.samples.map((sample) => sample.timeSeconds)).toEqual([0, 0.001, 0.002, 0.0025]);
    const expected = 10 * (1 - Math.exp(-2.5));
    expectClose(result.samples.at(-1)?.nodeVoltages.n2, expected, 2e-5);
  });
});
