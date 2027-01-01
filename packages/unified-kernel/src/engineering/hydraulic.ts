import {
  HydraulicPipeRequestSchema,
  HydraulicPipeResultSchema,
  type HydraulicPipeRequest,
  type HydraulicPipeResult,
  type HydraulicWarning,
} from '../schemas/hydraulic.js';

const GRAVITY = 9.81;
const LAMINAR_LIMIT = 2_000;
const TURBULENT_LIMIT = 4_000;

export class HydraulicCalculationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'HydraulicCalculationError';
    this.code = code;
  }
}

function swameeJain(reynolds: number, relativeRoughness: number): number {
  const denominator = Math.log10(relativeRoughness / 3.7 + 5.74 / reynolds ** 0.9);
  if (!Number.isFinite(denominator) || denominator === 0) {
    throw new HydraulicCalculationError('HYDRAULIC_FRICTION_INVALID', 'Le facteur de frottement turbulent n’est pas défini.');
  }
  return 0.25 / denominator ** 2;
}

/** Facteur de Darcy, avec une transition linéaire explicitement documentée. */
export function hydraulicFrictionFactor(reynolds: number, relativeRoughness: number): number {
  if (!Number.isFinite(reynolds) || reynolds < 0 || !Number.isFinite(relativeRoughness) || relativeRoughness < 0) {
    throw new HydraulicCalculationError('HYDRAULIC_INPUT_INVALID', 'Reynolds et rugosité relative doivent être finis et positifs.');
  }
  if (reynolds === 0) return 0;
  if (reynolds < LAMINAR_LIMIT) return 64 / reynolds;
  const turbulentAtLimit = swameeJain(TURBULENT_LIMIT, relativeRoughness);
  if (reynolds > TURBULENT_LIMIT) return swameeJain(reynolds, relativeRoughness);
  const laminarAtLimit = 64 / LAMINAR_LIMIT;
  const weight = (reynolds - LAMINAR_LIMIT) / (TURBULENT_LIMIT - LAMINAR_LIMIT);
  return (1 - weight) * laminarAtLimit + weight * turbulentAtLimit;
}

function assertFiniteValues(values: Record<string, number>, label: string): void {
  for (const [name, value] of Object.entries(values)) {
    if (!Number.isFinite(value)) {
      throw new HydraulicCalculationError('HYDRAULIC_NON_FINITE', `${label}.${name} n’est pas fini ; réduisez les valeurs d’entrée.`);
    }
  }
}

/**
 * Calcule un tronçon de conduite avec les équations de continuité,
 * Darcy–Weisbach et Swamee–Jain. Le modèle est pédagogique : il ne remplace
 * pas une étude de dimensionnement certifiée.
 *
 * Les équations et les cas de référence s’inspirent du cours MIT OpenPipeFlow
 * (KrunalPanchal1995/openpipeflow), sans exécuter son code Python.
 */
export function solveHydraulicPipe(request: unknown): HydraulicPipeResult {
  const input: HydraulicPipeRequest = HydraulicPipeRequestSchema.parse(request);
  const area = Math.PI * input.diameter ** 2 / 4;
  const velocity = input.flowRate / area;
  const reynolds = velocity * input.diameter / input.kinematicViscosity;
  const relativeRoughness = input.roughness / input.diameter;
  const frictionFactor = hydraulicFrictionFactor(reynolds, relativeRoughness);
  const velocityHead = velocity ** 2 / (2 * GRAVITY);
  const frictionHeadLoss = frictionFactor * (input.length / input.diameter) * velocityHead;
  const minorHeadLoss = input.minorLossCoefficient * velocityHead;
  const totalHeadLoss = frictionHeadLoss + minorHeadLoss;
  const pumpHead = input.staticHead + totalHeadLoss;
  const pressureDrop = input.density * GRAVITY * totalHeadLoss;
  const waterPower = input.density * GRAVITY * input.flowRate * pumpHead;
  const electricPower = waterPower / input.pumpEfficiency;
  const continuityError = Math.abs(area * velocity - input.flowRate);

  const derived = {
    area,
    velocity,
    reynolds,
    relativeRoughness,
    frictionFactor,
    velocityHead,
    frictionHeadLoss,
    minorHeadLoss,
    totalHeadLoss,
    pumpHead,
    pressureDrop,
    waterPower,
    electricPower,
  };
  assertFiniteValues(derived, 'Résultat hydraulique');
  assertFiniteValues({ continuityError }, 'Contrôle hydraulique');

  const flowRegime = input.flowRate === 0
    ? 'zero'
    : reynolds < LAMINAR_LIMIT
      ? 'laminar'
      : reynolds > TURBULENT_LIMIT
        ? 'turbulent'
        : 'transition';
  const warnings: HydraulicWarning[] = [];
  if (input.flowRate === 0) warnings.push('zero_flow');
  if (flowRegime === 'transition') warnings.push('transition_regime');
  if (velocity > input.maxVelocity) warnings.push('high_velocity');
  if (pumpHead < 0) warnings.push('negative_pump_head');
  if (relativeRoughness > 0.05) warnings.push('high_relative_roughness');

  const result: HydraulicPipeResult = {
    schemaVersion: 'nexus.hydraulic-pipe/v1',
    model: 'darcy-weisbach/swamee-jain/v1',
    units: {
      flowRate: 'm3/s', diameter: 'm', length: 'm', velocity: 'm/s', head: 'm', pressure: 'Pa', power: 'W',
    },
    inputs: input,
    derived: { ...derived, flowRegime },
    checks: {
      continuityError,
      allFinite: true,
    },
    warnings,
  };
  return HydraulicPipeResultSchema.parse(result);
}
