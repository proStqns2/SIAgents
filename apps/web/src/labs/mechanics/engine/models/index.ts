import { MechanicalSceneSchema, type MechanicalSceneIR } from '../../schema';
import { rk4Step } from '../rk4';
import type { MechanicsSample, SimulationOptions, SimulationResult, Vec2 } from '../types';
import {
  EPSILON,
  atwoodAcceleration,
  atwoodEffectiveMass,
  bodyKinematics,
  dissipationPower,
  dot2,
  energies,
  externalForceVector,
  firstBody,
  freeGroundHeight,
  inclinedForces,
  inclinedIsStatic,
  initialState,
  oscillatorParameters,
  primaryCoordinate,
  pivotConstraint,
  springConstraint,
} from './shared';

function projectedExternal(scene: MechanicalSceneIR, bodyId: string, axis: Vec2, time: number): number {
  return dot2(externalForceVector(scene, bodyId, time), axis);
}

/** Dérivée du modèle choisi. Les coordonnées sont en unités SI. */
export function derivative(time: number, state: number[], scene: MechanicalSceneIR): number[] {
  const body = firstBody(scene);
  const mass = body.massKg;
  const g = scene.environment.gravity;

  if (scene.presetType === 'inclined_plane') {
    const velocity = state[1] ?? 0;
    const forces = inclinedForces(scene);
    const external = projectedExternal(scene, body.id, forces.tangent, time);
    const tangential = forces.tangentialGravity + external - scene.environment.airDrag * velocity * Math.abs(velocity);
    if (inclinedIsStatic(scene, state, time)) return [velocity, 0];
    const direction = Math.abs(velocity) > EPSILON ? Math.sign(velocity) : Math.sign(tangential || 1);
    const acceleration = (tangential - direction * forces.dynamicFriction) / mass;
    return [velocity, acceleration];
  }

  if (scene.presetType === 'spring_mass_damper') {
    const spring = springConstraint(scene);
    const q = state[0] ?? 0;
    const velocity = state[1] ?? 0;
    const downward: Vec2 = [0, -1];
    const external = projectedExternal(scene, body.id, downward, time);
    const acceleration = g
      - (spring?.k ?? 0) * q / mass
      - (spring?.dampingC ?? 0) * velocity / mass
      + external / mass
      - scene.environment.airDrag * velocity * Math.abs(velocity) / mass;
    return [velocity, acceleration];
  }

  if (scene.presetType === 'pendulum') {
    const pivot = pivotConstraint(scene);
    const length = pivot?.length ?? 1;
    const theta = state[0] ?? 0;
    const omega = state[1] ?? 0;
    const tangent: Vec2 = [Math.cos(theta), Math.sin(theta)];
    const external = projectedExternal(scene, body.id, tangent, time);
    const acceleration = -(g / length) * Math.sin(theta)
      - (pivot?.dampingC ?? 0) * omega / (mass * length * length)
      + external / (mass * length);
    return [omega, acceleration];
  }

  if (scene.presetType === 'atwood_pulley') {
    const velocity = state[1] ?? 0;
    const effectiveMass = atwoodEffectiveMass(scene);
    const acceleration = atwoodAcceleration(scene, time)
      - scene.environment.airDrag * velocity * Math.abs(velocity) / effectiveMass;
    return [velocity, acceleration];
  }

  const vx = state[2];
  const vy = state[3];
  const velocityX = vx ?? body.initialVel[0];
  const velocityY = vy ?? body.initialVel[1];
  const speed = Math.hypot(velocityX, velocityY);
  const drag = scene.environment.airDrag * speed / mass;
  const external = externalForceVector(scene, body.id, time);
  return [
    velocityX,
    velocityY,
    external[0] / mass - drag * velocityX,
    -g + external[1] / mass - drag * velocityY,
  ];
}

function makeSample(scene: MechanicalSceneIR, time: number, state: number[], dissipatedWork: number): MechanicsSample {
  const derivativeState = derivative(time, state, scene);
  const bodies = bodyKinematics(scene, state, derivativeState);
  const energy = energies(scene, state, bodies, dissipatedWork);
  return {
    t: time,
    state: [...state],
    bodies,
    primary: primaryCoordinate(scene, state, derivativeState),
    ...energy,
    sliding: scene.presetType === 'inclined_plane' ? !inclinedIsStatic(scene, state, time) : false,
  };
}

function stabilize(scene: MechanicalSceneIR, state: number[], time: number): number[] {
  const next = [...state];
  if (scene.presetType === 'inclined_plane') {
    if (Math.abs(next[1] ?? 0) < 1e-8 || (inclinedIsStatic(scene, next, time) && Math.abs(next[1] ?? 0) < 1e-4)) next[1] = 0;
  }
  if (scene.presetType === 'projectile' || scene.presetType === 'custom') {
    const groundHeight = freeGroundHeight(scene);
    const verticalVelocity = next[3] ?? 0;
    if ((next[1] ?? 0) <= groundHeight) {
      next[1] = groundHeight;
      if (verticalVelocity < 0) {
        next[3] = -verticalVelocity * 0.35;
        next[2] = (next[2] ?? 0) * 0.8;
      }
    }
  }
  return next;
}

/** Intègre toute la trajectoire une seule fois ; la lecture utilise ensuite sampleAtTime. */
export function simulateScene(input: MechanicalSceneIR, options: SimulationOptions = {}): SimulationResult {
  const scene = MechanicalSceneSchema.parse(input);
  const config = scene.simulationConfig;
  const recordEvery = Math.max(1, Math.floor(options.recordEvery ?? 1));
  const steps = Math.max(1, Math.ceil(config.durationS / config.dt));
  let time = 0;
  let state = initialState(scene);
  let dissipatedWork = 0;
  const samples: MechanicsSample[] = [makeSample(scene, time, state, dissipatedWork)];
  const warnings: string[] = [];
  let groundContacts = 0;

  for (let step = 1; step <= steps; step += 1) {
    const dt = Math.min(config.dt, config.durationS - time);
    if (dt <= 0) break;
    const previousPower = dissipationPower(scene, state);
    const nextTime = time + dt;
    let next = rk4Step((t, value) => derivative(t, value, scene), time, state, dt);
    const freeBody = scene.presetType === 'projectile' || scene.presetType === 'custom';
    const impactVx = next[2] ?? 0;
    const impactVy = next[3] ?? 0;
    const impactsGround = freeBody && (next[1] ?? 0) <= freeGroundHeight(scene) && impactVy < 0;
    next = stabilize(scene, next, nextTime);
    if (impactsGround) {
      const mass = firstBody(scene).massKg;
      const beforeImpact = impactVx * impactVx + impactVy * impactVy;
      const afterImpact = (next[2] ?? 0) ** 2 + (next[3] ?? 0) ** 2;
      dissipatedWork += Math.max(0, 0.5 * mass * (beforeImpact - afterImpact));
      groundContacts += 1;
    }
    dissipatedWork += 0.5 * (previousPower + dissipationPower(scene, next)) * dt;
    time = nextTime;
    state = next;
    if (step % recordEvery === 0 || step === steps) samples.push(makeSample(scene, time, state, dissipatedWork));
  }

  if (scene.presetType === 'custom' && (scene.constraints.length > 0 || scene.bodies.length > 1)) {
    warnings.push('Montage custom : le solveur 2D actuel suit le premier solide ; les autres solides et liaisons ne sont pas résolus.');
  }
  if (scene.externalForces.some((force) => force.schedule === 'impulse')) {
    warnings.push('Forces impulse : convention rectangulaire de 50 ms appliquée par le modèle.');
  }
  if (groundContacts > 0) warnings.push(`Contact au sol : restitution 0,35 et frottement tangentiel 0,8 appliqués (${groundContacts} contact(s)).`);
  if (scene.presetType === 'inclined_plane' && scene.surfaces.length === 0) warnings.push('Plan incliné sans surface : angle et frottements par défaut.');

  return { scene, samples, durationS: config.durationS, dt: config.dt, warnings };
}

function interpolate(a: number, b: number, amount: number): number {
  return a + (b - a) * amount;
}

function interpolateVec(a: Vec2, b: Vec2, amount: number): Vec2 {
  return [interpolate(a[0], b[0], amount), interpolate(a[1], b[1], amount)];
}

/**Interpolation linéaire entre deux échantillons RK4 pour une lecture fluide. */
export function sampleAtTime(result: SimulationResult, time: number): MechanicsSample {
  const samples = result.samples;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last) throw new Error('Trajectoire vide.');
  const target = Math.max(0, Math.min(result.durationS, time));
  if (target <= first.t) return first;
  if (target >= last.t) return last;
  let low = 0;
  let high = samples.length - 1;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    const sample = samples[middle];
    if (!sample || sample.t < target) low = middle;
    else high = middle;
  }
  const a = samples[low] ?? first;
  const b = samples[high] ?? last;
  const amount = b.t === a.t ? 0 : (target - a.t) / (b.t - a.t);
  const state = a.state.map((value, index) => interpolate(value, b.state[index] ?? value, amount));
  const derivativeState = derivative(target, state, result.scene);
  const bodies: MechanicsSample['bodies'] = {};
  for (const [id, body] of Object.entries(a.bodies)) {
    const other = b.bodies[id] ?? body;
    bodies[id] = {
      position: interpolateVec(body.position, other.position, amount),
      velocity: interpolateVec(body.velocity, other.velocity, amount),
      acceleration: interpolateVec(body.acceleration, other.acceleration, amount),
    };
  }
  const energy = energies(result.scene, state, bodies, interpolate(a.dissipatedWork, b.dissipatedWork, amount));
  return {
    t: target,
    state,
    bodies,
    primary: primaryCoordinate(result.scene, state, derivativeState),
    ...energy,
    sliding: amount < 0.5 ? a.sliding : b.sliding,
  };
}

export interface StaticAnalysis {
  equilibrium: boolean;
  sliding: boolean;
  tangentialForce: number;
  normalForce: number;
  staticLimit: number;
  dynamicFriction: number;
  springEquilibrium: number | null;
  atwoodAcceleration: number | null;
  oscillator: ReturnType<typeof oscillatorParameters> | null;
}

export function analyzeStatics(scene: MechanicalSceneIR): StaticAnalysis {
  const body = firstBody(scene);
  const result: StaticAnalysis = {
    equilibrium: true,
    sliding: false,
    tangentialForce: 0,
    normalForce: 0,
    staticLimit: 0,
    dynamicFriction: 0,
    springEquilibrium: null,
    atwoodAcceleration: null,
    oscillator: scene.presetType === 'spring_mass_damper' ? oscillatorParameters(scene) : null,
  };
  if (scene.presetType === 'inclined_plane') {
    const forces = inclinedForces(scene);
    const external = projectedExternal(scene, body.id, forces.tangent, 0);
    result.tangentialForce = forces.tangentialGravity + external;
    result.normalForce = forces.normal;
    result.staticLimit = forces.staticLimit;
    result.dynamicFriction = forces.dynamicFriction;
    result.equilibrium = Math.abs(result.tangentialForce) <= forces.staticLimit + EPSILON;
    result.sliding = !result.equilibrium;
  } else if (scene.presetType === 'spring_mass_damper') {
    result.springEquilibrium = body.massKg * scene.environment.gravity / (springConstraint(scene)?.k ?? 1);
    result.equilibrium = true;
  } else if (scene.presetType === 'atwood_pulley') {
    result.atwoodAcceleration = atwoodAcceleration(scene);
    result.equilibrium = Math.abs(result.atwoodAcceleration) <= EPSILON;
    result.sliding = !result.equilibrium;
  }
  return result;
}

export { oscillatorParameters } from './shared';
export * from './shared';
