import type { MechanicalSceneIR } from '../../schema';
import type { ForceVector, MechanicsSample, Vec2 } from '../types';
import {
  externalForceMagnitude,
  externalForceVector,
  firstBody,
  inclinedForces,
  pivotConstraint,
  pulleyConstraint,
  scale2,
  springConstraint,
} from './shared';

function pushForce(
  forces: ForceVector[],
  id: string,
  label: string,
  from: Vec2,
  vector: Vec2,
  color: ForceVector['color'],
): void {
  forces.push({ id, label, from: [from[0], from[1]], vector: [vector[0], vector[1]], color });
}

/** Vecteurs physiques en unités SI ; le rendu seule change l’échelle d’affichage. */
export function computeForceVectors(scene: MechanicalSceneIR, sample: MechanicsSample): ForceVector[] {
  const forces: ForceVector[] = [];
  const body = firstBody(scene);
  const kinematics = sample.bodies[body.id];
  if (!kinematics) return forces;
  const g = scene.environment.gravity;
  const from = kinematics.position;

  if (scene.presetType === 'inclined_plane') {
    const model = inclinedForces(scene);
    pushForce(forces, 'weight', 'P', from, [0, -model.weight], 'weight');
    pushForce(forces, 'normal', 'R_N', from, scale2(model.normalVector, model.normal), 'normal');
    const velocity = sample.state[1] ?? 0;
    const direction = Math.abs(velocity) > 1e-6 ? Math.sign(velocity) : Math.sign(model.tangentialGravity || 1);
    const frictionMagnitude = sample.sliding ? model.dynamicFriction : Math.min(model.staticLimit, Math.abs(model.tangentialGravity));
    pushForce(forces, 'friction', 'f', from, scale2(model.tangent, -direction * frictionMagnitude), 'friction');
  } else if (scene.presetType === 'spring_mass_damper') {
    const spring = springConstraint(scene);
    const q = sample.state[0] ?? 0;
    const velocity = sample.state[1] ?? 0;
    pushForce(forces, 'weight', 'P', from, [0, -body.massKg * g], 'weight');
    pushForce(forces, 'tension', 'T_ressort', from, [0, (spring?.k ?? 0) * q], 'tension');
    pushForce(forces, 'friction', 'f_amort', from, [0, (spring?.dampingC ?? 0) * velocity], 'friction');
  } else if (scene.presetType === 'pendulum') {
    const pivot = pivotConstraint(scene);
    const length = pivot?.length ?? 1;
    const theta = sample.state[0] ?? 0;
    const omega = sample.state[1] ?? 0;
    const tension = Math.max(0, body.massKg * (g * Math.cos(theta) + length * omega * omega));
    const inward: Vec2 = [-Math.sin(theta), Math.cos(theta)];
    const tangent: Vec2 = [Math.cos(theta), Math.sin(theta)];
    pushForce(forces, 'weight', 'P', from, [0, -body.massKg * g], 'weight');
    pushForce(forces, 'tension', 'T', from, scale2(inward, tension), 'tension');
    pushForce(forces, 'friction', 'f_amort', from, scale2(tangent, -(pivot?.dampingC ?? 0) * omega / length), 'friction');
  } else if (scene.presetType === 'atwood_pulley') {
    const pulley = pulleyConstraint(scene);
    const [leftId, rightId] = pulley?.bodyIds ?? [body.id, scene.bodies[1]?.id ?? body.id];
    const left = scene.bodies.find((item) => item.id === leftId) ?? body;
    const right = scene.bodies.find((item) => item.id === rightId) ?? scene.bodies[1] ?? body;
    const acceleration = sample.primary.acceleration;
    for (const [item, tension, suffix] of [
      [left, left.massKg * (g - acceleration), '1'],
      [right, right.massKg * (g + acceleration), '2'],
    ] as const) {
      const itemKinematics = sample.bodies[item.id];
      if (!itemKinematics) continue;
      pushForce(forces, `weight-${item.id}`, `P_${suffix}`, itemKinematics.position, [0, -item.massKg * g], 'weight');
      pushForce(forces, `tension-${item.id}`, `T_${suffix}`, itemKinematics.position, [0, Math.max(0, tension)], 'tension');
      pushForce(forces, `velocity-${item.id}`, `v_${suffix}`, itemKinematics.position, itemKinematics.velocity, 'velocity');
      pushForce(forces, `acceleration-${item.id}`, `a_${suffix}`, itemKinematics.position, itemKinematics.acceleration, 'acceleration');
    }
    return forces;
  } else {
    pushForce(forces, 'weight', 'P', from, [0, -body.massKg * g], 'weight');
    const velocity = kinematics.velocity;
    const speed = Math.hypot(velocity[0], velocity[1]);
    pushForce(forces, 'drag', 'f_traînée', from, scale2(velocity, -scene.environment.airDrag * speed), 'friction');
    for (const force of scene.externalForces) {
      if (force.bodyId && force.bodyId !== body.id) continue;
      const magnitude = externalForceMagnitude(force, sample.t);
      const angle = force.angleDeg * Math.PI / 180;
      pushForce(forces, force.id, force.label, from, [magnitude * Math.cos(angle), magnitude * Math.sin(angle)], 'external');
    }
  }

  pushForce(forces, 'velocity', 'v', from, kinematics.velocity, 'velocity');
  pushForce(forces, 'acceleration', 'a', from, kinematics.acceleration, 'acceleration');
  return forces;
}

export function externalForceAt(scene: MechanicalSceneIR, bodyId: string, time: number): Vec2 {
  return externalForceVector(scene, bodyId, time);
}
