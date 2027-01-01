import type {
  MechanicalBody,
  MechanicalConstraint,
  MechanicalExternalForce,
  MechanicalSceneIR,
} from '../../schema';
import type { BodyKinematics, MechanicsSample, PrimaryCoordinate, Vec2 } from '../types';

export const EPSILON = 1e-7;

export function firstBody(scene: MechanicalSceneIR): MechanicalBody {
  const body = scene.bodies[0];
  if (!body) throw new Error('La scène doit contenir au moins un solide.');
  return body;
}

export function bodyById(scene: MechanicalSceneIR, id: string): MechanicalBody | undefined {
  return scene.bodies.find((body) => body.id === id);
}

export function springConstraint(scene: MechanicalSceneIR): Extract<MechanicalConstraint, { type: 'spring' }> | undefined {
  return scene.constraints.find((constraint): constraint is Extract<MechanicalConstraint, { type: 'spring' }> => constraint.type === 'spring');
}

export function pivotConstraint(scene: MechanicalSceneIR): Extract<MechanicalConstraint, { type: 'pivot' }> | undefined {
  return scene.constraints.find((constraint): constraint is Extract<MechanicalConstraint, { type: 'pivot' }> => constraint.type === 'pivot');
}

export function pulleyConstraint(scene: MechanicalSceneIR): Extract<MechanicalConstraint, { type: 'pulley' }> | undefined {
  return scene.constraints.find((constraint): constraint is Extract<MechanicalConstraint, { type: 'pulley' }> => constraint.type === 'pulley');
}

export function size3(size: MechanicalBody['size']): [number, number, number] {
  if (typeof size === 'number') return [size, size, size];
  if (Array.isArray(size)) return size.length === 2 ? [size[0], size[1], size[0]] : [size[0], size[1], size[2]];
  return [size.width, size.height, size.depth ?? size.width];
}

export function add2(a: Vec2, b: Vec2): Vec2 {
  return [a[0] + b[0], a[1] + b[1]];
}

export function scale2(vector: Vec2, scalar: number): Vec2 {
  return [vector[0] * scalar, vector[1] * scalar];
}

export function dot2(a: Vec2, b: Vec2): number {
  return a[0] * b[0] + a[1] * b[1];
}

export function norm2(vector: Vec2): number {
  return Math.hypot(vector[0], vector[1]);
}

export function externalForceMagnitude(force: MechanicalExternalForce, time: number): number {
  if (force.schedule === 'constant') return force.magnitude;
  if (force.schedule === 'sinusoidal') return force.magnitude * Math.sin(2 * Math.PI * (force.frequencyHz ?? 0) * time);
  // Une impulsion est représentée par une impulsion rectangulaire de 50 ms.
  // Cette convention est explicitée dans le rapport plutôt que cachée.
  return time >= 0 && time <= 0.05 ? force.magnitude : 0;
}

export function externalForceVector(
  scene: MechanicalSceneIR,
  bodyId: string | undefined,
  time: number,
): Vec2 {
  let x = 0;
  let y = 0;
  for (const force of scene.externalForces) {
    if (force.bodyId && force.bodyId !== bodyId) continue;
    const magnitude = externalForceMagnitude(force, time);
    const angle = force.angleDeg * Math.PI / 180;
    x += magnitude * Math.cos(angle);
    y += magnitude * Math.sin(angle);
  }
  return [x, y];
}

export function primaryDefinition(scene: MechanicalSceneIR): { label: string; unit: string; kind: '1d' | '2d' } {
  if (scene.presetType === 'pendulum') return { label: 'θ', unit: 'rad', kind: '1d' };
  if (scene.presetType === 'projectile' || scene.presetType === 'custom') return { label: 'y', unit: 'm', kind: '2d' };
  return { label: 'x', unit: 'm', kind: '1d' };
}

export function initialState(scene: MechanicalSceneIR): number[] {
  const body = firstBody(scene);
  switch (scene.presetType) {
    case 'inclined_plane': {
      const geometry = inclinedGeometry(scene);
      return [body.initialPos[0], dot2(body.initialVel, geometry.tangent)];
    }
    case 'spring_mass_damper': {
      const anchor = springAnchor(scene);
      const restLength = springConstraint(scene)?.restLength ?? 1;
      return [anchor[1] - restLength - body.initialPos[1], -body.initialVel[1]];
    }
    case 'pendulum': {
      const pivot = pivotConstraint(scene);
      const anchor = pivot?.anchor ?? [0, 0];
      const length = pivot?.length ?? 1;
      const dx = body.initialPos[0] - anchor[0];
      const dy = body.initialPos[1] - anchor[1];
      const theta = Math.atan2(dx, -dy);
      const omega = (body.initialVel[0] * Math.cos(theta) + body.initialVel[1] * Math.sin(theta)) / length;
      return [theta, omega];
    }
    case 'atwood_pulley': {
      const geometry = atwoodGeometry(scene);
      return [
        (geometry.right.initialPos[1] - geometry.left.initialPos[1]) / 2,
        (-geometry.left.initialVel[1] + geometry.right.initialVel[1]) / 2,
      ];
    }
    case 'projectile':
    case 'custom':
      return [body.initialPos[0], body.initialPos[1], body.initialVel[0], body.initialVel[1]];
  }
}

function stationaryBody(body: MechanicalBody): BodyKinematics {
  return { position: [body.initialPos[0], body.initialPos[1]], velocity: [0, 0], acceleration: [0, 0] };
}

/** Géométrie commune au solveur, au SVG et à la vue 3D. */
export function inclinedGeometry(scene: MechanicalSceneIR): {
  angleRad: number;
  tangent: Vec2;
  normal: Vec2;
  center: Vec2;
  start: Vec2;
  end: Vec2;
  halfHeight: number;
} {
  const body = firstBody(scene);
  const surface = scene.surfaces[0];
  const angleRad = (surface?.angleDeg ?? 30) * Math.PI / 180;
  const tangent: Vec2 = [Math.cos(angleRad), -Math.sin(angleRad)];
  const normal: Vec2 = [Math.sin(angleRad), Math.cos(angleRad)];
  const halfHeight = size3(body.size)[1] / 2;
  const center: Vec2 = [body.initialPos[0] - normal[0] * halfHeight, body.initialPos[1] - normal[1] * halfHeight];
  const length = surface?.length ?? 4;
  return {
    angleRad,
    tangent,
    normal,
    center,
    start: add2(center, scale2(tangent, -length / 2)),
    end: add2(center, scale2(tangent, length / 2)),
    halfHeight,
  };
}

export function springAnchor(scene: MechanicalSceneIR): Vec2 {
  return [firstBody(scene).initialPos[0], 1.5];
}

export function atwoodGeometry(scene: MechanicalSceneIR): {
  left: MechanicalBody;
  right: MechanicalBody;
  radius: number;
  centerX: number;
  centerY: number;
  referenceY: number;
  leftX: number;
  rightX: number;
} {
  const body = firstBody(scene);
  const pulley = pulleyConstraint(scene);
  const [leftId, rightId] = pulley?.bodyIds ?? [body.id, scene.bodies[1]?.id ?? body.id];
  const left = bodyById(scene, leftId) ?? body;
  const right = bodyById(scene, rightId) ?? scene.bodies[1] ?? body;
  const radius = pulley?.radius ?? 0.25;
  const centerX = (left.initialPos[0] + right.initialPos[0]) / 2;
  const referenceY = (left.initialPos[1] + right.initialPos[1]) / 2;
  return {
    left,
    right,
    radius,
    centerX,
    centerY: referenceY + radius,
    referenceY,
    leftX: centerX - radius,
    rightX: centerX + radius,
  };
}

export function atwoodEffectiveMass(scene: MechanicalSceneIR): number {
  const geometry = atwoodGeometry(scene);
  const pulley = pulleyConstraint(scene);
  return geometry.left.massKg + geometry.right.massKg
    + (pulley?.inertiaJ ?? 0) / (geometry.radius * geometry.radius);
}

/** Accélération généralisée sans traînée ; q est positif quand la masse de gauche descend. */
export function atwoodAcceleration(scene: MechanicalSceneIR, time = 0): number {
  const geometry = atwoodGeometry(scene);
  const downward: Vec2 = [0, -1];
  const upward: Vec2 = [0, 1];
  const generalizedExternal = dot2(externalForceVector(scene, geometry.left.id, time), downward)
    + dot2(externalForceVector(scene, geometry.right.id, time), upward);
  return ((geometry.left.massKg - geometry.right.massKg) * scene.environment.gravity
    + generalizedExternal) / atwoodEffectiveMass(scene);
}

export function freeGroundHeight(scene: MechanicalSceneIR): number {
  const body = firstBody(scene);
  const [width, height] = size3(body.size);
  return body.shape === 'sphere' ? width / 2 : height / 2;
}

export function bodyKinematics(
  scene: MechanicalSceneIR,
  state: number[],
  derivativeState: number[],
): Record<string, BodyKinematics> {
  const body = firstBody(scene);
  const result: Record<string, BodyKinematics> = {};
  for (const item of scene.bodies) result[item.id] = stationaryBody(item);

  if (scene.presetType === 'inclined_plane') {
    const geometry = inclinedGeometry(scene);
    const q = state[0] ?? 0;
    const velocity = state[1] ?? 0;
    const acceleration = derivativeState[1] ?? 0;
    result[body.id] = {
      position: add2(body.initialPos, scale2(geometry.tangent, q - body.initialPos[0])),
      velocity: scale2(geometry.tangent, velocity),
      acceleration: scale2(geometry.tangent, acceleration),
    };
    return result;
  }

  if (scene.presetType === 'spring_mass_damper') {
    const spring = springConstraint(scene);
    const anchor = springAnchor(scene);
    const q = state[0] ?? 0;
    const velocity = state[1] ?? 0;
    const acceleration = derivativeState[1] ?? 0;
    const restLength = spring?.restLength ?? 1;
    result[body.id] = {
      position: [anchor[0], anchor[1] - restLength - q],
      velocity: [0, -velocity],
      acceleration: [0, -acceleration],
    };
    return result;
  }

  if (scene.presetType === 'pendulum') {
    const pivot = pivotConstraint(scene);
    const anchor = pivot?.anchor ?? [0, 1.5];
    const length = pivot?.length ?? 1;
    const theta = state[0] ?? 0;
    const omega = state[1] ?? 0;
    const alpha = derivativeState[1] ?? 0;
    const position: Vec2 = [anchor[0] + length * Math.sin(theta), anchor[1] - length * Math.cos(theta)];
    result[body.id] = {
      position,
      velocity: [length * Math.cos(theta) * omega, length * Math.sin(theta) * omega],
      acceleration: [
        length * (-Math.sin(theta) * omega * omega + Math.cos(theta) * alpha),
        length * (Math.cos(theta) * omega * omega + Math.sin(theta) * alpha),
      ],
    };
    return result;
  }

  if (scene.presetType === 'atwood_pulley') {
    const geometry = atwoodGeometry(scene);
    const q = state[0] ?? 0;
    const velocity = state[1] ?? 0;
    const acceleration = derivativeState[1] ?? 0;
    result[geometry.left.id] = {
      position: [geometry.leftX, geometry.referenceY - q],
      velocity: [0, -velocity],
      acceleration: [0, -acceleration],
    };
    result[geometry.right.id] = {
      position: [geometry.rightX, geometry.referenceY + q],
      velocity: [0, velocity],
      acceleration: [0, acceleration],
    };
    return result;
  }

  const [x, y, vx, vy] = state;
  result[body.id] = {
    position: [x ?? body.initialPos[0], y ?? body.initialPos[1]],
    velocity: [vx ?? body.initialVel[0], vy ?? body.initialVel[1]],
    acceleration: [derivativeState[2] ?? 0, derivativeState[3] ?? 0],
  };
  return result;
}

export function primaryCoordinate(
  scene: MechanicalSceneIR,
  state: number[],
  derivativeState: number[],
): PrimaryCoordinate {
  const definition = primaryDefinition(scene);
  if (definition.kind === '2d') {
    return {
      ...definition,
      value: state[1] ?? 0,
      velocity: state[3] ?? 0,
      acceleration: derivativeState[3] ?? 0,
    };
  }
  return {
    ...definition,
    value: state[0] ?? 0,
    velocity: state[1] ?? 0,
    acceleration: derivativeState[1] ?? 0,
  };
}

export function inclinedForces(scene: MechanicalSceneIR): {
  angleRad: number;
  weight: number;
  normal: number;
  tangentialGravity: number;
  staticLimit: number;
  dynamicFriction: number;
  tangent: Vec2;
  normalVector: Vec2;
} {
  const body = firstBody(scene);
  const surface = scene.surfaces[0];
  const angleRad = (surface?.angleDeg ?? 30) * Math.PI / 180;
  const weight = body.massKg * scene.environment.gravity;
  const normal = weight * Math.cos(angleRad);
  const tangentialGravity = weight * Math.sin(angleRad);
  return {
    angleRad,
    weight,
    normal,
    tangentialGravity,
    staticLimit: (surface?.muStatic ?? 0) * normal,
    dynamicFriction: (surface?.muDynamic ?? 0) * normal,
    tangent: [Math.cos(angleRad), -Math.sin(angleRad)],
    normalVector: [Math.sin(angleRad), Math.cos(angleRad)],
  };
}

export function inclinedIsStatic(scene: MechanicalSceneIR, state: number[], time = 0): boolean {
  const velocity = state[1] ?? 0;
  if (Math.abs(velocity) > 1e-5) return false;
  const forces = inclinedForces(scene);
  const external = externalForceVector(scene, firstBody(scene).id, time);
  const tangential = forces.tangentialGravity + dot2(external, forces.tangent);
  return Math.abs(tangential) <= forces.staticLimit + EPSILON;
}

export function energies(
  scene: MechanicalSceneIR,
  state: number[],
  bodies: Record<string, BodyKinematics>,
  dissipatedWork: number,
): Pick<MechanicsSample, 'kineticEnergy' | 'potentialEnergy' | 'mechanicalEnergy' | 'dissipatedWork'> {
  const body = firstBody(scene);
  const g = scene.environment.gravity;
  let kineticEnergy = 0;
  let potentialEnergy = 0;

  if (scene.presetType === 'spring_mass_damper') {
    const spring = springConstraint(scene);
    const q = state[0] ?? 0;
    const velocity = state[1] ?? 0;
    kineticEnergy = 0.5 * body.massKg * velocity * velocity;
    potentialEnergy = 0.5 * (spring?.k ?? 0) * q * q - body.massKg * g * q;
  } else if (scene.presetType === 'pendulum') {
    const pivot = pivotConstraint(scene);
    const length = pivot?.length ?? 1;
    const theta = state[0] ?? 0;
    const omega = state[1] ?? 0;
    kineticEnergy = 0.5 * body.massKg * length * length * omega * omega;
    potentialEnergy = body.massKg * g * length * (1 - Math.cos(theta));
  } else if (scene.presetType === 'atwood_pulley') {
    const geometry = atwoodGeometry(scene);
    const pulley = pulleyConstraint(scene);
    const radius = geometry.radius;
    const inertia = pulley?.inertiaJ ?? 0;
    const velocity = state[1] ?? 0;
    kineticEnergy = 0.5 * (geometry.left.massKg + geometry.right.massKg + inertia / (radius * radius)) * velocity * velocity;
    potentialEnergy = scene.bodies.reduce((sum, item) => sum + item.massKg * g * (bodies[item.id]?.position[1] ?? item.initialPos[1]), 0);
  } else if (scene.presetType === 'inclined_plane') {
    const velocity = state[1] ?? 0;
    kineticEnergy = 0.5 * body.massKg * velocity * velocity;
    potentialEnergy = body.massKg * g * (bodies[body.id]?.position[1] ?? body.initialPos[1]);
  } else {
    const vx = state[2] ?? 0;
    const vy = state[3] ?? 0;
    kineticEnergy = 0.5 * body.massKg * (vx * vx + vy * vy);
    potentialEnergy = body.massKg * g * (state[1] ?? body.initialPos[1]);
  }

  return { kineticEnergy, potentialEnergy, mechanicalEnergy: kineticEnergy + potentialEnergy, dissipatedWork };
}

export function dissipationPower(scene: MechanicalSceneIR, state: number[]): number {
  if (scene.presetType === 'inclined_plane') {
    const velocity = state[1] ?? 0;
    const friction = inclinedIsStatic(scene, state) ? 0 : inclinedForces(scene).dynamicFriction * Math.abs(velocity);
    return friction + scene.environment.airDrag * Math.abs(velocity) ** 3;
  }
  if (scene.presetType === 'spring_mass_damper') {
    const velocity = state[1] ?? 0;
    return (springConstraint(scene)?.dampingC ?? 0) * velocity * velocity
      + scene.environment.airDrag * Math.abs(velocity) ** 3;
  }
  if (scene.presetType === 'pendulum') {
    const omega = state[1] ?? 0;
    return (pivotConstraint(scene)?.dampingC ?? 0) * omega * omega;
  }
  if (scene.presetType === 'atwood_pulley') {
    const velocity = state[1] ?? 0;
    return scene.environment.airDrag * Math.abs(velocity) * velocity * velocity;
  }
  const vx = state[2] ?? 0;
  const vy = state[3] ?? 0;
  return scene.environment.airDrag * Math.pow(Math.hypot(vx, vy), 3);
}

export interface OscillatorParameters {
  omega0: number;
  zeta: number;
  qualityFactor: number;
  period: number;
  regime: 'undamped' | 'pseudo-periodic' | 'critical' | 'aperiodic';
}

export function oscillatorParameters(scene: MechanicalSceneIR): OscillatorParameters {
  const body = firstBody(scene);
  const spring = springConstraint(scene);
  const k = spring?.k ?? 0;
  const c = spring?.dampingC ?? 0;
  const m = body.massKg;
  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  const qualityFactor = c === 0 ? Number.POSITIVE_INFINITY : Math.sqrt(k * m) / c;
  const period = omega0 === 0 ? Number.POSITIVE_INFINITY : 2 * Math.PI / omega0;
  const regime = c === 0 ? 'undamped' : Math.abs(zeta - 1) <= 0.02 ? 'critical' : zeta < 1 ? 'pseudo-periodic' : 'aperiodic';
  return { omega0, zeta, qualityFactor, period, regime };
}
