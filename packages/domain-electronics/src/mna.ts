import type { ElectronicsBlueprint, ElectronicsComponent } from '@nexus-cad/unified-kernel';
import {
  add,
  conjugate,
  divide,
  isZero,
  magnitude,
  multiply,
  subtract,
  type ComplexValue,
  complex,
} from './complex.js';

export interface ComponentPower {
  P: number;
  Q: number;
  S: number;
  cosPhi: number;
}

export interface MnaResult {
  analysisType: 'dc' | 'ac';
  frequencyHz: number | null;
  nodeVoltages: Record<string, ComplexValue>;
  branchCurrents: Record<string, ComplexValue>;
  componentPowers: Record<string, ComponentPower>;
}

export interface SolveElectronicsOptions {
  /** Fréquence exigée pour une analyse AC ; aucun défaut numérique n’est supposé. */
  frequencyHz?: number;
}

export class ElectronicsSolverError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ElectronicsSolverError';
    this.code = code;
  }
}

interface VoltageSource {
  component: ElectronicsComponent;
  voltage: ComplexValue;
}

interface ImpedanceBranch {
  component: ElectronicsComponent;
  impedance: ComplexValue;
  open: boolean;
}

interface CurrentSource {
  component: ElectronicsComponent;
  current: ComplexValue;
  open: boolean;
}

function requiredValue(component: ElectronicsComponent): number {
  if (component.value === undefined || !Number.isFinite(component.value)) {
    throw new ElectronicsSolverError('MISSING_COMPONENT_VALUE', `${component.id} requiert une valeur numérique explicite.`);
  }
  return component.value;
}

function assertNonNegative(value: number, component: ElectronicsComponent): void {
  if (value < 0) {
    throw new ElectronicsSolverError('INVALID_COMPONENT_VALUE', `${component.id} ne peut pas avoir une valeur négative.`);
  }
}

function solveLinearSystem(matrix: ComplexValue[][], rhs: ComplexValue[]): ComplexValue[] {
  const size = rhs.length;
  const a = matrix.map((row) => row.map((value) => ({ ...value })));
  const b = rhs.map((value) => ({ ...value }));
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (magnitude(a[row]?.[column] ?? complex(0)) > magnitude(a[pivot]?.[column] ?? complex(0))) pivot = row;
    }
    const pivotValue = a[pivot]?.[column];
    if (!pivotValue || isZero(pivotValue)) {
      throw new ElectronicsSolverError('SINGULAR_MATRIX', 'La matrice MNA est singulière ; vérifier les nœuds et les sources.');
    }
    if (pivot !== column) {
      [a[column], a[pivot]] = [a[pivot] as ComplexValue[], a[column] as ComplexValue[]];
      [b[column], b[pivot]] = [b[pivot] as ComplexValue, b[column] as ComplexValue];
    }
    for (let row = column + 1; row < size; row += 1) {
      const rowValue = a[row]?.[column];
      const pivotRowValue = a[column]?.[column];
      if (!rowValue || !pivotRowValue || isZero(rowValue)) continue;
      const factor = divide(rowValue, pivotRowValue);
      for (let index = column; index < size; index += 1) {
        const current = a[row]?.[index] ?? complex(0);
        const pivotEntry = a[column]?.[index] ?? complex(0);
        const targetRow = a[row] ?? [];
        a[row] = targetRow;
        targetRow[index] = subtract(current, multiply(factor, pivotEntry));
      }
      b[row] = subtract(b[row] ?? complex(0), multiply(factor, b[column] ?? complex(0)));
    }
  }
  const solution = Array.from({ length: size }, () => complex(0));
  for (let row = size - 1; row >= 0; row -= 1) {
    let value = b[row] ?? complex(0);
    for (let column = row + 1; column < size; column += 1) {
      value = subtract(value, multiply(a[row]?.[column] ?? complex(0), solution[column] ?? complex(0)));
    }
    const diagonal = a[row]?.[row];
    if (!diagonal || isZero(diagonal)) {
      throw new ElectronicsSolverError('SINGULAR_MATRIX', 'La matrice MNA est singulière lors de la substitution.');
    }
    solution[row] = divide(value, diagonal);
  }
  return solution;
}

function power(voltage: ComplexValue, current: ComplexValue): ComponentPower {
  const apparent = multiply(voltage, conjugate(current));
  const S = magnitude(apparent);
  return {
    P: apparent.re,
    Q: apparent.im,
    S,
    cosPhi: S > 1e-12 ? apparent.re / S : 0,
  };
}

/**
 * Solveur MNA déterministe pour les dipôles R/L/C, sources V/I et GND.
 * Les composants nonlinear ou non supportés sont refusés explicitement.
 */
export function solveElectronics(
  blueprint: ElectronicsBlueprint,
  options: SolveElectronicsOptions = {},
): MnaResult {
  if (blueprint.analysisType === 'transient') {
    throw new ElectronicsSolverError('TRANSIENT_OPTIONS_REQUIRED', 'Utiliser solveTransientElectronics avec durée, pas et conditions initiales explicites.');
  }
  const analysisType = blueprint.analysisType;
  let frequencyHz: number | null = null;
  let omega = 0;
  if (analysisType === 'ac') {
    const requestedFrequency = options.frequencyHz;
    if (requestedFrequency === undefined || !Number.isFinite(requestedFrequency) || requestedFrequency <= 0) {
      throw new ElectronicsSolverError('FREQUENCY_REQUIRED', 'Une fréquence AC strictement positive est requise.');
    }
    frequencyHz = requestedFrequency;
    omega = 2 * Math.PI * requestedFrequency;
  }
  const variableNodes = blueprint.nodes.map((node) => node.id).filter((id) => id !== '0');
  const nodeIndexes = new Map(variableNodes.map((id, index) => [id, index]));
  const voltageSources: VoltageSource[] = [];
  const impedanceBranches: ImpedanceBranch[] = [];
  const currentSources: CurrentSource[] = [];

  for (const component of blueprint.components) {
    const { nodeA, nodeB, kind } = component;
    if (kind === 'PROBE') continue;
    if (['D', 'OPAMP', 'SWITCH'].includes(kind)) {
      throw new ElectronicsSolverError('UNSUPPORTED_COMPONENT', `${kind} sur ${component.id} — Bientôt.`);
    }
    if (kind === 'GND') {
      if (nodeA !== nodeB) voltageSources.push({ component, voltage: complex(0) });
      continue;
    }
    if (kind === 'R') {
      const resistance = requiredValue(component);
      assertNonNegative(resistance, component);
      if (resistance === 0) voltageSources.push({ component, voltage: complex(0) });
      else impedanceBranches.push({ component, impedance: complex(resistance), open: false });
      continue;
    }
    if (kind === 'L') {
      const inductance = requiredValue(component);
      assertNonNegative(inductance, component);
      if (analysisType === 'dc' || omega === 0 || inductance === 0) {
        voltageSources.push({ component, voltage: complex(0) });
      } else {
        impedanceBranches.push({ component, impedance: complex(0, omega * inductance), open: false });
      }
      continue;
    }
    if (kind === 'C') {
      const capacitance = requiredValue(component);
      assertNonNegative(capacitance, component);
      if (analysisType === 'dc' || omega === 0 || capacitance === 0) {
        impedanceBranches.push({ component, impedance: complex(0), open: true });
      } else {
        impedanceBranches.push({
          component,
          impedance: divide(complex(1), complex(0, omega * capacitance)),
          open: false,
        });
      }
      continue;
    }
    if (kind === 'V_DC' || kind === 'V_AC') {
      const value = requiredValue(component);
      const active = (analysisType === 'dc' && kind === 'V_DC') || (analysisType === 'ac' && kind === 'V_AC');
      voltageSources.push({
        component,
        voltage: active ? complex(value, analysisType === 'ac' ? component.valueImaginary ?? 0 : 0) : complex(0),
      });
      continue;
    }
    if (kind === 'I_DC') {
      const value = requiredValue(component);
      currentSources.push({
        component,
        current: analysisType === 'dc' ? complex(value) : complex(0),
        open: analysisType !== 'dc',
      });
    }
  }

  const nodeCount = variableNodes.length;
  const size = nodeCount + voltageSources.length;
  const matrix = Array.from({ length: size }, () => Array.from({ length: size }, () => complex(0)));
  const rhs = Array.from({ length: size }, () => complex(0));
  const admittance = (impedance: ComplexValue): ComplexValue => divide(complex(1), impedance);
  const stampImpedance = (branch: ImpedanceBranch): void => {
    if (branch.open) return;
    const y = admittance(branch.impedance);
    const a = nodeIndexes.get(branch.component.nodeA);
    const b = nodeIndexes.get(branch.component.nodeB);
    if (a !== undefined) matrix[a]![a] = add(matrix[a]![a] ?? complex(0), y);
    if (b !== undefined) matrix[b]![b] = add(matrix[b]![b] ?? complex(0), y);
    if (a !== undefined && b !== undefined) {
      matrix[a]![b] = subtract(matrix[a]![b] ?? complex(0), y);
      matrix[b]![a] = subtract(matrix[b]![a] ?? complex(0), y);
    }
  };
  impedanceBranches.forEach(stampImpedance);
  for (const source of currentSources) {
    if (source.open || isZero(source.current)) continue;
    const a = nodeIndexes.get(source.component.nodeA);
    const b = nodeIndexes.get(source.component.nodeB);
    if (a !== undefined) rhs[a] = subtract(rhs[a] ?? complex(0), source.current);
    if (b !== undefined) rhs[b] = add(rhs[b] ?? complex(0), source.current);
  }
  voltageSources.forEach((source, sourceIndex) => {
    const branchIndex = nodeCount + sourceIndex;
    const a = nodeIndexes.get(source.component.nodeA);
    const b = nodeIndexes.get(source.component.nodeB);
    if (a !== undefined) {
      matrix[a]![branchIndex] = add(matrix[a]![branchIndex] ?? complex(0), complex(1));
      matrix[branchIndex]![a] = add(matrix[branchIndex]![a] ?? complex(0), complex(1));
    }
    if (b !== undefined) {
      matrix[b]![branchIndex] = subtract(matrix[b]![branchIndex] ?? complex(0), complex(1));
      matrix[branchIndex]![b] = subtract(matrix[branchIndex]![b] ?? complex(0), complex(1));
    }
    rhs[branchIndex] = source.voltage;
  });

  const solution = size === 0 ? [] : solveLinearSystem(matrix, rhs);
  const voltage = (node: string): ComplexValue => {
    if (node === '0') return complex(0);
    const index = nodeIndexes.get(node);
    return index === undefined ? complex(0) : solution[index] ?? complex(0);
  };
  const nodeVoltages: Record<string, ComplexValue> = { '0': complex(0) };
  for (const node of variableNodes) nodeVoltages[node] = voltage(node);
  const branchCurrents: Record<string, ComplexValue> = {};
  const componentPowers: Record<string, ComponentPower> = {};
  const record = (component: ElectronicsComponent, current: ComplexValue): void => {
    branchCurrents[component.id] = current;
    componentPowers[component.id] = power(subtract(voltage(component.nodeA), voltage(component.nodeB)), current);
  };
  impedanceBranches.forEach((branch) => {
    const current = branch.open
      ? complex(0)
      : divide(subtract(voltage(branch.component.nodeA), voltage(branch.component.nodeB)), branch.impedance);
    record(branch.component, current);
  });
  currentSources.forEach((source) => record(source.component, source.open ? complex(0) : source.current));
  voltageSources.forEach((source, sourceIndex) => {
    record(source.component, solution[nodeCount + sourceIndex] ?? complex(0));
  });
  blueprint.components.filter((component) => component.kind === 'PROBE').forEach((component) => record(component, complex(0)));

  return { analysisType, frequencyHz, nodeVoltages, branchCurrents, componentPowers };
}

export interface TheveninNortonResult {
  probeId: string;
  Vth: ComplexValue;
  Rth: ComplexValue;
  IN: ComplexValue | null;
  steps: {
    openCircuitVoltage: ComplexValue;
    testCurrent: ComplexValue;
    testVoltage: ComplexValue;
    deactivatedSources: string[];
  };
  warning?: string;
}

/** Réduction de Thévenin/Norton DC en deux résolutions MNA indépendantes. */
export function solveTheveninNorton(
  blueprint: ElectronicsBlueprint,
  probeId: string,
): TheveninNortonResult {
  if (blueprint.analysisType !== 'dc') {
    throw new ElectronicsSolverError('EQUIVALENT_DC_ONLY', 'Thévenin/Norton est disponible en DC uniquement ; AC/transitoire — Bientôt.');
  }
  const probe = blueprint.probes.find((item) => item.id === probeId);
  if (!probe) throw new ElectronicsSolverError('PROBE_NOT_FOUND', `Sonde ${probeId} introuvable.`);
  const openCircuit = solveElectronics(blueprint);
  const voltageAt = (result: MnaResult, node: string): ComplexValue => result.nodeVoltages[node] ?? complex(0);
  const Vth = subtract(voltageAt(openCircuit, probe.nodeA), voltageAt(openCircuit, probe.nodeB));
  const deactivatedSources: string[] = [];
  const components = blueprint.components.map((component): ElectronicsComponent => {
    if (component.kind === 'V_DC' || component.kind === 'V_AC') {
      deactivatedSources.push(component.id);
      return { ...component, kind: 'R', value: 0, unit: 'ohm' };
    }
    if (component.kind === 'I_DC') {
      deactivatedSources.push(component.id);
      return { ...component, kind: 'C', value: 0, unit: 'F' };
    }
    return component;
  });
  const testId = `test-${probe.id}`;
  if (components.some((component) => component.id === testId)) {
    throw new ElectronicsSolverError('TEST_ID_CONFLICT', `Identifiant de test ${testId} déjà utilisé.`);
  }
  const testCurrent = complex(1);
  const testBlueprint: ElectronicsBlueprint = {
    ...blueprint,
    components: [
      ...components,
      {
        id: testId,
        kind: 'I_DC',
        nodeA: probe.nodeB,
        nodeB: probe.nodeA,
        value: 1,
        unit: 'A',
      },
    ],
  };
  const testResult = solveElectronics(testBlueprint);
  const testVoltage = subtract(voltageAt(testResult, probe.nodeA), voltageAt(testResult, probe.nodeB));
  const Rth = divide(testVoltage, testCurrent);
  const isZeroResistance = magnitude(Rth) <= 1e-12;
  const IN = isZeroResistance ? null : divide(Vth, Rth);
  return {
    probeId,
    Vth,
    Rth,
    IN,
    steps: {
      openCircuitVoltage: Vth,
      testCurrent,
      testVoltage,
      deactivatedSources,
    },
    ...(isZeroResistance ? { warning: 'Rth est nul : le courant de Norton n’est pas fini ; résultat non réduit.' } : {}),
  };
}
