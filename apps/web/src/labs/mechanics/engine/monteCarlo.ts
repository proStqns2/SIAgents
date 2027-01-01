import { MechanicalSceneSchema, type MechanicalSceneIR } from '../schema';
import { simulateScene } from './models/index';
import { springConstraint } from './models/shared';

export interface MonteCarloOptions {
  runs?: number;
  seed?: number;
  /** Nombre maximal d’échantillons temporels conservés par trajectoire. */
  sampleCount?: number;
}

export interface PercentileSeries {
  p10: number[];
  p50: number[];
  p90: number[];
}

export interface HistogramBin {
  x0: number;
  x1: number;
  count: number;
}

export interface MonteCarloResult {
  runs: number;
  seed: number;
  times: number[];
  position: PercentileSeries;
  velocity: PercentileSeries;
  finalSpeed: { mean: number; std: number; p10: number; p50: number; p90: number };
  probabilitySliding: number;
  probabilityThreshold: number;
  threshold: number;
  histogram: HistogramBin[];
  sampling: string;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4_294_967_296;
  };
}

function normal(random: () => number, mean: number, sigma: number): number {
  if (sigma <= 0) return mean;
  const u = Math.max(1e-12, random());
  const v = random();
  return mean + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function uniform(random: () => number, amplitude: number): number {
  return amplitude === 0 ? 0 : (random() * 2 - 1) * amplitude;
}

function sampleScene(input: MechanicalSceneIR, random: () => number): MechanicalSceneIR {
  const scene = MechanicalSceneSchema.parse(input);
  const next = JSON.parse(JSON.stringify(scene)) as MechanicalSceneIR;
  for (const body of next.bodies) {
    const uncertainty = body.uncertainty;
    if (!uncertainty) continue;
    body.massKg = Math.max(0.001, normal(random, body.massKg, body.massKg * uncertainty.massRelPct / 100));
    body.initialPos = [
      body.initialPos[0] + uniform(random, uncertainty.posAbs),
      body.initialPos[1] + uniform(random, uncertainty.posAbs),
    ];
    body.initialVel = [
      body.initialVel[0] + uniform(random, uncertainty.velAbs),
      body.initialVel[1] + uniform(random, uncertainty.velAbs),
    ];
  }
  for (const surface of next.surfaces) {
    surface.muStatic = Math.max(0, Math.min(10, normal(random, surface.muStatic, surface.muUncertaintyAbs)));
    surface.muDynamic = Math.max(0, Math.min(10, normal(random, surface.muDynamic, surface.muUncertaintyAbs)));
  }
  return MechanicalSceneSchema.parse(next);
}

export function percentile(values: number[], probability: number): number {
  if (values.length === 0) throw new Error('Percentile demandé sur une série vide.');
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const a = sorted[lower] ?? 0;
  const b = sorted[upper] ?? a;
  return a + (b - a) * (position - lower);
}

function seriesPercentiles(runs: number[][]): PercentileSeries {
  const count = runs[0]?.length ?? 0;
  const p10: number[] = [];
  const p50: number[] = [];
  const p90: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const values = runs.map((run) => run[index] ?? 0);
    p10.push(percentile(values, 0.1));
    p50.push(percentile(values, 0.5));
    p90.push(percentile(values, 0.9));
  }
  return { p10, p50, p90 };
}

function thresholdFor(scene: MechanicalSceneIR): number {
  const body = scene.bodies[0];
  if (!body) return 1;
  if (scene.presetType === 'inclined_plane') return 0.1;
  if (scene.presetType === 'spring_mass_damper') {
    const k = springConstraint(scene)?.k ?? 1;
    return Math.abs(body.massKg * scene.environment.gravity / k) + 0.5;
  }
  if (scene.presetType === 'pendulum') return 0.5;
  if (scene.presetType === 'atwood_pulley') return 0.5;
  return body.initialPos[1] + 1;
}

function histogram(values: number[], binCount = 18): HistogramBin[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || 1;
  const low = min - spread * 0.001;
  const high = max + spread * 0.001;
  const width = (high - low) / binCount;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    x0: low + index * width,
    x1: low + (index + 1) * width,
    count: 0,
  }));
  for (const value of values) {
    const index = Math.max(0, Math.min(binCount - 1, Math.floor((value - low) / width)));
    const bin = bins[index];
    if (bin) bin.count += 1;
  }
  return bins;
}

/** Exécution pur et seedable, aussi bien dans le thread que dans le worker. */
export function runMonteCarlo(input: MechanicalSceneIR, options: MonteCarloOptions = {}): MonteCarloResult {
  const scene = MechanicalSceneSchema.parse(input);
  const runs = Math.max(1, Math.min(2_000, Math.floor(options.runs ?? scene.simulationConfig.monteCarloRuns)));
  const seed = (options.seed ?? 1729) >>> 0;
  const random = mulberry32(seed);
  const requestedSamples = Math.max(20, Math.min(240, options.sampleCount ?? 120));
  const steps = Math.ceil(scene.simulationConfig.durationS / scene.simulationConfig.dt);
  const recordEvery = Math.max(1, Math.ceil(steps / requestedSamples));
  const positionRuns: number[][] = [];
  const velocityRuns: number[][] = [];
  const finalSpeeds: number[] = [];
  let slidingCount = 0;
  let thresholdCount = 0;
  let times: number[] = [];
  const threshold = thresholdFor(scene);

  for (let run = 0; run < runs; run += 1) {
    const sampled = sampleScene(scene, random);
    const result = simulateScene(sampled, { recordEvery });
    const runTimes = result.samples.map((sample) => sample.t);
    if (run === 0) times = runTimes;
    if (runTimes.length !== times.length) throw new Error(`Grille temporelle incompatible au tirage ${run + 1}.`);
    const positions = result.samples.map((sample) => sample.primary.value);
    const velocities = result.samples.map((sample) => sample.primary.velocity);
    positionRuns.push(positions);
    velocityRuns.push(velocities);
    const last = result.samples[result.samples.length - 1];
    if (!last) throw new Error(`Trajectoire vide au tirage ${run + 1}.`);
    const finalSpeed = scene.presetType === 'projectile' || scene.presetType === 'custom'
      ? Math.hypot(last.state[2] ?? 0, last.state[3] ?? 0)
      : Math.abs(last.primary.velocity);
    finalSpeeds.push(finalSpeed);
    const moved = result.samples.some((sample) => Math.abs(sample.primary.value - (positions[0] ?? 0)) > 0.02);
    if (scene.presetType === 'inclined_plane' ? moved || last.sliding : finalSpeed > 0.05) slidingCount += 1;
    if (Math.abs(last.primary.value) > threshold) thresholdCount += 1;
  }

  const mean = finalSpeeds.reduce((sum, value) => sum + value, 0) / runs;
  const variance = finalSpeeds.reduce((sum, value) => sum + (value - mean) ** 2, 0) / runs;
  return {
    runs,
    seed,
    times,
    position: seriesPercentiles(positionRuns),
    velocity: seriesPercentiles(velocityRuns),
    finalSpeed: {
      mean,
      std: Math.sqrt(variance),
      p10: percentile(finalSpeeds, 0.1),
      p50: percentile(finalSpeeds, 0.5),
      p90: percentile(finalSpeeds, 0.9),
    },
    probabilitySliding: slidingCount / runs,
    probabilityThreshold: thresholdCount / runs,
    threshold,
    histogram: histogram(finalSpeeds),
    sampling: 'masse μ normal ; position/vitesse uniformes ; μ_surface normal',
  };
}
