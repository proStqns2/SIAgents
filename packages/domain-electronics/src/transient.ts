import type { ElectronicsBlueprint, ElectronicsComponent } from '@nexus-cad/unified-kernel';
import { subtract, type ComplexValue } from './complex.js';
import { ElectronicsSolverError, solveElectronics } from './mna.js';

export interface TransientInitialConditions {
  capacitorVoltages?: Record<string, number>;
  inductorCurrents?: Record<string, number>;
}

export interface SolveTransientOptions {
  durationSeconds: number;
  timeStepSeconds: number;
  initialConditions: TransientInitialConditions;
}

export interface TransientSample {
  timeSeconds: number;
  nodeVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
}

export interface TransientResult {
  method: 'trapezoidal';
  durationSeconds: number;
  timeStepSeconds: number;
  samples: TransientSample[];
  verification: 'Non vérifié';
}

interface History {
  voltage: number;
  current: number;
}

interface IntegrationResult {
  result: ReturnType<typeof solveElectronics>;
  history: Map<string, History>;
  currents: Record<string, number>;
}

const MAX_SUBSTEPS = 2048;
const CONVERGENCE_TOLERANCE = 1e-6;
const MAX_INTEGRATION_WORK = 250_000;

function real(value: ComplexValue | undefined, label: string): number {
  if (!value) throw new ElectronicsSolverError('MISSING_RESULT', `${label}: résultat absent.`);
  if (Math.abs(value.im) > 1e-8) throw new ElectronicsSolverError('NON_REAL_RESULT', `${label}: résultat transitoire non réel.`);
  return value.re;
}

function requiredNode(result: ReturnType<typeof solveElectronics>, node: string): ComplexValue {
  const value = result.nodeVoltages[node];
  if (!value) throw new ElectronicsSolverError('MISSING_RESULT', `Tension du nœud ${node} absente.`);
  return value;
}

function finite(value: number | undefined, label: string): number {
  if (value === undefined || !Number.isFinite(value)) {
    throw new ElectronicsSolverError('INVALID_INITIAL_CONDITION', `${label} doit être un nombre fini explicite.`);
  }
  return value;
}

function assertSupported(blueprint: ElectronicsBlueprint): void {
  const supported = new Set(['R', 'L', 'C', 'V_DC', 'I_DC', 'GND', 'PROBE']);
  for (const component of blueprint.components) {
    if (!supported.has(component.kind)) {
      throw new ElectronicsSolverError('UNSUPPORTED_TRANSIENT_COMPONENT', `${component.kind} sur ${component.id} — Bientôt.`);
    }
    if ((component.kind === 'L' || component.kind === 'C') && (component.value === undefined || component.value <= 0)) {
      throw new ElectronicsSolverError('INVALID_TRANSIENT_VALUE', `${component.id} requiert une valeur ${component.kind} strictement positive.`);
    }
  }
}

function initialBlueprint(
  blueprint: ElectronicsBlueprint,
  initialConditions: TransientInitialConditions,
): ElectronicsBlueprint {
  const capacitorVoltages = initialConditions.capacitorVoltages ?? {};
  const inductorCurrents = initialConditions.inductorCurrents ?? {};
  if (typeof capacitorVoltages !== 'object' || capacitorVoltages === null || Array.isArray(capacitorVoltages)
    || typeof inductorCurrents !== 'object' || inductorCurrents === null || Array.isArray(inductorCurrents)) {
    throw new ElectronicsSolverError('INVALID_INITIAL_CONDITION', 'Les conditions initiales doivent être des objets JSON.');
  }
  const capacitorIds = new Set(blueprint.components.filter((component) => component.kind === 'C').map((component) => component.id));
  const inductorIds = new Set(blueprint.components.filter((component) => component.kind === 'L').map((component) => component.id));
  for (const id of Object.keys(capacitorVoltages)) {
    if (!capacitorIds.has(id)) throw new ElectronicsSolverError('UNKNOWN_INITIAL_CONDITION', `Condensateur initial inconnu : ${id}.`);
  }
  for (const id of Object.keys(inductorCurrents)) {
    if (!inductorIds.has(id)) throw new ElectronicsSolverError('UNKNOWN_INITIAL_CONDITION', `Bobine initiale inconnue : ${id}.`);
  }
  const components = blueprint.components.map((component): ElectronicsComponent => {
    if (component.kind === 'C') {
      return { ...component, kind: 'V_DC', value: finite(capacitorVoltages[component.id], `Condensateur ${component.id}`), unit: 'V' };
    }
    if (component.kind === 'L') {
      return { ...component, kind: 'I_DC', value: finite(inductorCurrents[component.id], `Bobine ${component.id}`), unit: 'A' };
    }
    return component;
  });
  return { ...blueprint, analysisType: 'dc', components };
}

function stateHistory(
  blueprint: ElectronicsBlueprint,
  initial: ReturnType<typeof solveElectronics>,
  initialConditions: TransientInitialConditions,
): Map<string, History> {
  const history = new Map<string, History>();
  for (const component of blueprint.components) {
    if (component.kind === 'C') {
      history.set(component.id, {
        voltage: finite(initialConditions.capacitorVoltages?.[component.id], `Condensateur ${component.id}`),
        current: real(initial.branchCurrents[component.id], `Courant initial ${component.id}`),
      });
    }
    if (component.kind === 'L') {
      history.set(component.id, {
        voltage: real(subtract(
          requiredNode(initial, component.nodeA),
          requiredNode(initial, component.nodeB),
        ), `Tension initiale ${component.id}`),
        current: finite(initialConditions.inductorCurrents?.[component.id], `Bobine ${component.id}`),
      });
    }
  }
  return history;
}

function sample(
  timeSeconds: number,
  blueprint: ElectronicsBlueprint,
  result: ReturnType<typeof solveElectronics>,
  currents: Record<string, number>,
): TransientSample {
  const nodeVoltages: Record<string, number> = {};
  for (const node of blueprint.nodes) nodeVoltages[node.id] = real(result.nodeVoltages[node.id], `Nœud ${node.id}`);
  const branchCurrents: Record<string, number> = { ...currents };
  for (const component of blueprint.components) {
    if (component.kind === 'L' || component.kind === 'C') continue;
    const value = result.branchCurrents[component.id];
    // Un GND court-circuité n'a pas de branche MNA distincte : ne pas inventer
    // un courant qui n'a pas été calculé par le solveur.
    if (value) branchCurrents[component.id] = real(value, `Composant ${component.id}`);
  }
  return { timeSeconds, nodeVoltages, branchCurrents };
}

function cloneHistory(history: Map<string, History>): Map<string, History> {
  return new Map(Array.from(history, ([id, state]) => [id, { ...state }]));
}

function companion(
  component: ElectronicsComponent,
  previous: History,
  dt: number,
): { components: ElectronicsComponent[]; historyCurrent: number; conductance: number } {
  const value = component.value;
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    throw new ElectronicsSolverError('INVALID_TRANSIENT_VALUE', `${component.id} requiert une valeur ${component.kind} strictement positive.`);
  }
  const conductance = component.kind === 'L' ? dt / (2 * value) : 2 * value / dt;
  const resistance = 1 / conductance;
  if (!Number.isFinite(conductance) || conductance <= 0 || !Number.isFinite(resistance) || resistance <= 0) {
    throw new ElectronicsSolverError('NUMERICAL_RANGE', `${component.id} produit un équivalent numérique non fini.`);
  }
  const historyCurrent = component.kind === 'L'
    ? previous.current + conductance * previous.voltage
    : -conductance * previous.voltage - previous.current;
  if (!Number.isFinite(historyCurrent)) {
    throw new ElectronicsSolverError('NUMERICAL_OVERFLOW', `${component.id} produit un historique non fini.`);
  }
  return {
    components: [
      { id: `${component.id}__trapezoid_r`, kind: 'R', nodeA: component.nodeA, nodeB: component.nodeB, value: resistance, unit: 'ohm' },
      { id: `${component.id}__trapezoid_i`, kind: 'I_DC', nodeA: component.nodeA, nodeB: component.nodeB, value: historyCurrent, unit: 'A' },
    ],
    historyCurrent,
    conductance,
  };
}

/**
 * Intègre un intervalle avec un nombre fixe de sous-pas trapézoïdaux. L
historique est recopié pour que chaque essai de convergence reparte du même
état initial, jamais d'un essai plus grossier.
 */
function integrateInterval(
  blueprint: ElectronicsBlueprint,
  initialHistory: Map<string, History>,
  start: number,
  end: number,
  substeps: number,
  work: { value: number },
): IntegrationResult {
  const dt = (end - start) / substeps;
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new ElectronicsSolverError('INVALID_TIME_STEP', 'Pas de temps non positif pendant l’intégration.');
  }
  work.value += substeps;
  if (work.value > MAX_INTEGRATION_WORK) {
    throw new ElectronicsSolverError('TOO_MANY_STEPS', 'Le budget de calcul transitoire est dépassé ; réduire la durée ou augmenter le pas.');
  }
  let history = cloneHistory(initialHistory);
  let result: ReturnType<typeof solveElectronics> | null = null;
  let currents: Record<string, number> = {};
  for (let index = 0; index < substeps; index += 1) {
    const components: ElectronicsComponent[] = [];
    const nextHistory = new Map<string, History>();
    const usedIds = new Set(blueprint.components.map((component) => component.id));
    for (const component of blueprint.components) {
      if (component.kind !== 'L' && component.kind !== 'C') {
        components.push(component);
        continue;
      }
      const previous = history.get(component.id);
      if (!previous) throw new ElectronicsSolverError('MISSING_HISTORY', `Historique absent pour ${component.id}.`);
      const equivalent = companion(component, previous, dt);
      const resistanceId = `${component.id}__trapezoid_r`;
      const currentId = `${component.id}__trapezoid_i`;
      if (usedIds.has(resistanceId) || usedIds.has(currentId)) {
        throw new ElectronicsSolverError('TEST_ID_CONFLICT', `Identifiant équivalent en conflit pour ${component.id}.`);
      }
      usedIds.add(resistanceId);
      usedIds.add(currentId);
      components.push(...equivalent.components);
      nextHistory.set(component.id, { ...previous, current: equivalent.historyCurrent });
    }
    result = solveElectronics({ ...blueprint, analysisType: 'dc', components });
    const nextCurrents: Record<string, number> = {};
    for (const component of blueprint.components) {
      if (component.kind !== 'L' && component.kind !== 'C') continue;
      const previous = history.get(component.id);
      if (!previous) throw new ElectronicsSolverError('MISSING_HISTORY', `Historique absent pour ${component.id}.`);
      const equivalent = companion(component, previous, dt);
      const voltage = real(subtract(requiredNode(result, component.nodeA), requiredNode(result, component.nodeB)), `Tension ${component.id}`);
      const current = equivalent.conductance * voltage + equivalent.historyCurrent;
      if (!Number.isFinite(current)) throw new ElectronicsSolverError('NUMERICAL_OVERFLOW', `Courant non fini pour ${component.id}.`);
      nextCurrents[component.id] = current;
      nextHistory.set(component.id, { voltage, current });
    }
    history = nextHistory;
    currents = nextCurrents;
  }
  if (!result) throw new ElectronicsSolverError('MISSING_RESULT', 'Aucun résultat transitoire calculé.');
  return { result, history, currents };
}

function relativeDifference(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.POSITIVE_INFINITY;
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

function convergenceError(a: IntegrationResult, b: IntegrationResult, blueprint: ElectronicsBlueprint): number {
  let error = 0;
  for (const node of blueprint.nodes) {
    error = Math.max(error, relativeDifference(
      real(a.result.nodeVoltages[node.id], `Nœud ${node.id}`),
      real(b.result.nodeVoltages[node.id], `Nœud ${node.id}`),
    ));
  }
  for (const component of blueprint.components) {
    const aCurrent = a.currents[component.id] ?? (a.result.branchCurrents[component.id]
      ? real(a.result.branchCurrents[component.id], `Composant ${component.id}`)
      : undefined);
    const bCurrent = b.currents[component.id] ?? (b.result.branchCurrents[component.id]
      ? real(b.result.branchCurrents[component.id], `Composant ${component.id}`)
      : undefined);
    if (aCurrent !== undefined || bCurrent !== undefined) {
      error = Math.max(error, relativeDifference(aCurrent ?? 0, bCurrent ?? 0));
    }
  }
  for (const [id, state] of a.history) {
    const other = b.history.get(id);
    if (!other) return Number.POSITIVE_INFINITY;
    error = Math.max(error, relativeDifference(state.voltage, other.voltage), relativeDifference(state.current, other.current));
  }
  return error;
}

/** Estimation conservative utilisée seulement pour éviter le raffinement inutile. */
function estimatedTimeConstant(blueprint: ElectronicsBlueprint): number {
  const resistances = blueprint.components.flatMap((component) => component.kind === 'R' && component.value !== undefined && component.value > 0 ? [component.value] : []);
  const capacitances = blueprint.components.flatMap((component) => component.kind === 'C' && component.value !== undefined && component.value > 0 ? [component.value] : []);
  const inductances = blueprint.components.flatMap((component) => component.kind === 'L' && component.value !== undefined && component.value > 0 ? [component.value] : []);
  let estimate = Number.POSITIVE_INFINITY;
  for (const capacitance of capacitances) {
    for (const resistance of resistances) estimate = Math.min(estimate, resistance * capacitance);
  }
  for (const inductance of inductances) {
    for (const resistance of resistances) estimate = Math.min(estimate, inductance / resistance);
    for (const capacitance of capacitances) estimate = Math.min(estimate, Math.sqrt(inductance * capacitance));
  }
  return estimate;
}

/**
 * Transitoire linéaire R/L/C par intégration trapézoïdale.
 * Les conditions initiales sont imposées par une résolution de point de
 * fonctionnement. Les grands pas font l’objet de raffinements internes jusqu’à convergence ;
 * les échantillons publics restent aux instants demandés par l'utilisateur.
 */
export function solveTransientElectronics(
  blueprint: ElectronicsBlueprint,
  options: SolveTransientOptions,
): TransientResult {
  if (!options || typeof options !== 'object' || !options.initialConditions || typeof options.initialConditions !== 'object') {
    throw new ElectronicsSolverError('INVALID_INITIAL_CONDITION', 'Durée, pas et conditions initiales explicites sont obligatoires.');
  }
  assertSupported(blueprint);
  if (!Number.isFinite(options.durationSeconds) || options.durationSeconds <= 0) {
    throw new ElectronicsSolverError('INVALID_DURATION', 'La durée transitoire doit être strictement positive.');
  }
  if (!Number.isFinite(options.timeStepSeconds) || options.timeStepSeconds <= 0) {
    throw new ElectronicsSolverError('INVALID_TIME_STEP', 'Le pas transitoire doit être strictement positif.');
  }
  const stepCount = Math.max(1, Math.ceil(options.durationSeconds / options.timeStepSeconds - 1e-12));
  if (stepCount > 100_000) throw new ElectronicsSolverError('TOO_MANY_STEPS', 'Le transitoire est limité à 100 000 pas.');
  const initial = solveElectronics(initialBlueprint(blueprint, options.initialConditions));
  let history = stateHistory(blueprint, initial, options.initialConditions);
  const initialCurrents: Record<string, number> = {};
  for (const component of blueprint.components) {
    if (component.kind === 'L') initialCurrents[component.id] = finite(options.initialConditions.inductorCurrents?.[component.id], `Bobine ${component.id}`);
    if (component.kind === 'C') initialCurrents[component.id] = real(initial.branchCurrents[component.id], `Condensateur ${component.id}`);
  }
  const samples = [sample(0, blueprint, initial, initialCurrents)];
  const timeConstant = estimatedTimeConstant(blueprint);
  const work = { value: 0 };

  for (let step = 1; step <= stepCount; step += 1) {
    const start = (step - 1) * options.timeStepSeconds;
    const end = Math.min(options.durationSeconds, step * options.timeStepSeconds);
    const dt = end - start;
    if (dt <= 0) throw new ElectronicsSolverError('INVALID_TIME_STEP', 'Pas de temps non positif pendant l’intégration.');
    let accepted: IntegrationResult;
    // Un pas très petit devant une constante de temps estimée ne nécessite pas
    // de double résolution. Sinon, on compare n et 2n sous-pas et on raffine.
    if (Number.isFinite(timeConstant) && dt <= timeConstant * 0.05) {
      accepted = integrateInterval(blueprint, history, start, end, 1, work);
    } else {
      let coarse = integrateInterval(blueprint, history, start, end, 1, work);
      let substeps = 2;
      let fine = integrateInterval(blueprint, history, start, end, substeps, work);
      while (convergenceError(coarse, fine, blueprint) > CONVERGENCE_TOLERANCE) {
        if (substeps >= MAX_SUBSTEPS) {
          throw new ElectronicsSolverError('TRANSIENT_CONVERGENCE_FAILED', 'La convergence transitoire n’est pas atteinte ; réduire timeStepSeconds ou simplifier le circuit.');
        }
        coarse = fine;
        substeps *= 2;
        fine = integrateInterval(blueprint, history, start, end, substeps, work);
      }
      accepted = fine;
    }
    history = accepted.history;
    samples.push(sample(end, blueprint, accepted.result, accepted.currents));
  }
  return {
    method: 'trapezoidal',
    durationSeconds: options.durationSeconds,
    timeStepSeconds: options.timeStepSeconds,
    samples,
    verification: 'Non vérifié',
  };
}
