import { createId, EntitySchema, type Entity, type LineEntity, type Vec2 } from '@nexus-cad/unified-kernel';

const EPSILON = 1e-8;
const TAU = Math.PI * 2;

export interface CadOperationResult {
  /** Entités modifiées ou nouvelles à appliquer au document. */
  entities: Entity[];
  affectedIds: string[];
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

function subtract(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function scale(point: Vec2, factor: number): Vec2 {
  return { x: point.x * factor, y: point.y * factor };
}

function cross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

function cloneWithId(entity: Entity, changes: object): Entity {
  return EntitySchema.parse({ ...entity, ...changes, id: createId('ent') }) as Entity;
}

function twoLines(entities: Entity[], operation: string): [LineEntity, LineEntity] {
  if (entities.length !== 2 || entities.some((entity) => entity.kind !== 'line')) {
    throw new Error(`${operation} : sélectionnez exactement deux lignes.`);
  }
  return entities as [LineEntity, LineEntity];
}

function intersection(first: LineEntity, second: LineEntity): { point: Vec2; targetT: number; boundaryU: number } | null {
  const targetDirection = subtract(first.end, first.start);
  const boundaryDirection = subtract(second.end, second.start);
  const denominator = cross(targetDirection, boundaryDirection);
  if (Math.abs(denominator) < EPSILON) return null;
  const offset = subtract(second.start, first.start);
  const targetT = cross(offset, boundaryDirection) / denominator;
  const boundaryU = cross(offset, targetDirection) / denominator;
  return {
    point: add(first.start, scale(targetDirection, targetT)),
    targetT,
    boundaryU,
  };
}

function replaceVertex(line: LineEntity, vertex: Vec2, replacement: Vec2): LineEntity {
  if (distance(line.start, vertex) <= EPSILON) return { ...line, start: replacement };
  if (distance(line.end, vertex) <= EPSILON) return { ...line, end: replacement };
  throw new Error('Le sommet commun est introuvable sur une des lignes.');
}

function findCorner(entities: Entity[], operation: string): {
  first: LineEntity;
  second: LineEntity;
  vertex: Vec2;
  firstOther: Vec2;
  secondOther: Vec2;
} {
  const [first, second] = twoLines(entities, operation);
  const firstEndpoints = [first.start, first.end];
  const secondEndpoints = [second.start, second.end];
  for (const vertex of firstEndpoints) {
    if (secondEndpoints.some((endpoint) => distance(vertex, endpoint) <= EPSILON)) {
      const firstOther = distance(first.start, vertex) <= EPSILON ? first.end : first.start;
      const secondOther = distance(second.start, vertex) <= EPSILON ? second.end : second.start;
      if (distance(firstOther, vertex) <= EPSILON || distance(secondOther, vertex) <= EPSILON) {
        throw new Error(`${operation} : les lignes ne doivent pas être de longueur nulle.`);
      }
      return { first, second, vertex, firstOther, secondOther };
    }
  }
  throw new Error(`${operation} : les deux lignes doivent partager un sommet.`);
}

function cornerDirections(corner: ReturnType<typeof findCorner>): { first: Vec2; second: Vec2; firstLength: number; secondLength: number; theta: number } {
  const firstVector = subtract(corner.firstOther, corner.vertex);
  const secondVector = subtract(corner.secondOther, corner.vertex);
  const firstLength = Math.hypot(firstVector.x, firstVector.y);
  const secondLength = Math.hypot(secondVector.x, secondVector.y);
  const first = scale(firstVector, 1 / firstLength);
  const second = scale(secondVector, 1 / secondLength);
  const dot = Math.max(-1, Math.min(1, first.x * second.x + first.y * second.y));
  const theta = Math.acos(dot);
  if (theta < 1e-4 || Math.PI - theta < 1e-4) {
    throw new Error('Le raccord est impossible sur des lignes colinéaires.');
  }
  return { first, second, firstLength, secondLength, theta };
}

function positiveSweep(start: number, end: number): number {
  const sweep = ((end - start) % TAU + TAU) % TAU;
  return sweep <= EPSILON ? TAU : sweep;
}

function arcMidpoint(center: Vec2, radius: number, start: number, sweep: number): Vec2 {
  const angle = start + sweep / 2;
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
}

/** Offset à gauche pour une distance positive, à droite pour une distance négative. */
export function offsetEntities(entities: Entity[], distanceValue: number): CadOperationResult {
  if (entities.length === 0) throw new Error('OFFSET : sélectionnez au moins une entité.');
  if (!Number.isFinite(distanceValue) || Math.abs(distanceValue) < EPSILON) {
    throw new Error('OFFSET : la distance doit être non nulle.');
  }
  if (entities.some((entity) => !['line', 'circle', 'arc'].includes(entity.kind))) {
    throw new Error('OFFSET : seuls les lignes, cercles et arcs sont pris en charge.');
  }
  const clones = entities.map((entity): Entity => {
    if (entity.kind === 'line') {
      const direction = subtract(entity.end, entity.start);
      const length = Math.hypot(direction.x, direction.y);
      if (length <= EPSILON) throw new Error('OFFSET : une ligne est de longueur nulle.');
      const normal = { x: -direction.y / length, y: direction.x / length };
      const delta = scale(normal, distanceValue);
      return cloneWithId(entity, { start: add(entity.start, delta), end: add(entity.end, delta) });
    }
    if (entity.kind !== 'circle' && entity.kind !== 'arc') {
      throw new Error('OFFSET : seuls les lignes, cercles et arcs sont pris en charge.');
    }
    const radius = entity.radius + distanceValue;
    if (radius <= EPSILON) throw new Error('OFFSET : le rayon résultant doit rester strictement positif.');
    return cloneWithId(entity, { radius });
  });
  return { entities: clones, affectedIds: clones.map((entity) => entity.id) };
}

/** Prolonge la première ligne jusqu’à la seconde ligne sélectionnée. */
export function extendEntities(entities: Entity[]): CadOperationResult {
  const [target, boundary] = twoLines(entities, 'EXTEND');
  const hit = intersection(target, boundary);
  if (!hit || hit.boundaryU < -EPSILON || hit.boundaryU > 1 + EPSILON) {
    throw new Error('EXTEND : les lignes ne se croisent pas sur le segment de référence.');
  }
  if (hit.targetT > 1 + EPSILON) {
    return { entities: [{ ...target, end: hit.point }], affectedIds: [target.id] };
  }
  if (hit.targetT < -EPSILON) {
    return { entities: [{ ...target, start: hit.point }], affectedIds: [target.id] };
  }
  throw new Error('EXTEND : l’intersection est déjà sur le segment.');
}

/** Rogne la première ligne à son intersection avec la seconde ; keep choisit le côté à conserver. */
export function trimEntities(entities: Entity[], keep?: Vec2): CadOperationResult {
  const [target, boundary] = twoLines(entities, 'TRIM');
  const hit = intersection(target, boundary);
  if (!hit || hit.boundaryU < -EPSILON || hit.boundaryU > 1 + EPSILON || hit.targetT < -EPSILON || hit.targetT > 1 + EPSILON) {
    throw new Error('TRIM : les lignes ne se coupent pas sur les deux segments.');
  }
  const startPart = { ...target, end: hit.point };
  const endPart = { ...target, start: hit.point };
  if (distance(startPart.start, startPart.end) <= EPSILON || distance(endPart.start, endPart.end) <= EPSILON) {
    throw new Error('TRIM : le rognage produirait une ligne de longueur nulle.');
  }
  const reference = keep ?? target.start;
  const startMidpoint = scale(add(target.start, hit.point), 0.5);
  const endMidpoint = scale(add(hit.point, target.end), 0.5);
  const keepStart = distance(reference, startMidpoint) <= distance(reference, endMidpoint);
  return { entities: [keepStart ? startPart : endPart], affectedIds: [target.id] };
}

/** Biseau entre deux lignes partageant un sommet. */
export function chamferEntities(entities: Entity[], distanceValue: number): CadOperationResult {
  if (!Number.isFinite(distanceValue) || distanceValue <= EPSILON) {
    throw new Error('CHAMFER : la distance doit être strictement positive.');
  }
  const cornerData = findCorner(entities, 'CHAMFER');
  const directions = cornerDirections(cornerData);
  if (distanceValue >= directions.firstLength || distanceValue >= directions.secondLength) {
    throw new Error('CHAMFER : la distance doit être inférieure à chaque segment.');
  }
  const firstTangent = add(cornerData.vertex, scale(directions.first, distanceValue));
  const secondTangent = add(cornerData.vertex, scale(directions.second, distanceValue));
  const first = replaceVertex(cornerData.first, cornerData.vertex, firstTangent);
  const second = replaceVertex(cornerData.second, cornerData.vertex, secondTangent);
  const chamfer = cloneWithId(cornerData.first, { start: firstTangent, end: secondTangent }) as LineEntity;
  return { entities: [first, second, chamfer], affectedIds: [first.id, second.id, chamfer.id] };
}

/** Raccord circulaire tangent entre deux lignes partageant un sommet. */
export function filletEntities(entities: Entity[], radius: number): CadOperationResult {
  if (!Number.isFinite(radius) || radius <= EPSILON) {
    throw new Error('FILLET : le rayon doit être strictement positif.');
  }
  const cornerData = findCorner(entities, 'FILLET');
  const directions = cornerDirections(cornerData);
  const halfAngle = directions.theta / 2;
  const tangentDistance = radius / Math.tan(halfAngle);
  if (!Number.isFinite(tangentDistance) || tangentDistance >= directions.firstLength || tangentDistance >= directions.secondLength) {
    throw new Error('FILLET : le rayon est trop grand pour ces segments.');
  }
  const bisector = scale(add(directions.first, directions.second), 1 / Math.hypot(directions.first.x + directions.second.x, directions.first.y + directions.second.y));
  const center = add(cornerData.vertex, scale(bisector, radius / Math.sin(halfAngle)));
  const firstTangent = add(cornerData.vertex, scale(directions.first, tangentDistance));
  const secondTangent = add(cornerData.vertex, scale(directions.second, tangentDistance));
  const first = replaceVertex(cornerData.first, cornerData.vertex, firstTangent);
  const second = replaceVertex(cornerData.second, cornerData.vertex, secondTangent);
  const firstAngle = Math.atan2(firstTangent.y - center.y, firstTangent.x - center.x);
  const secondAngle = Math.atan2(secondTangent.y - center.y, secondTangent.x - center.x);
  const arcA = { startAngle: firstAngle, endAngle: secondAngle, sweep: positiveSweep(firstAngle, secondAngle) };
  const arcB = { startAngle: secondAngle, endAngle: firstAngle, sweep: positiveSweep(secondAngle, firstAngle) };
  const midpointA = arcMidpoint(center, radius, arcA.startAngle, arcA.sweep);
  const midpointB = arcMidpoint(center, radius, arcB.startAngle, arcB.sweep);
  const arc = distance(midpointA, cornerData.vertex) <= distance(midpointB, cornerData.vertex) ? arcA : arcB;
  const fillet = cloneWithId(cornerData.first, {
    kind: 'arc',
    center,
    radius,
    startAngle: arc.startAngle,
    endAngle: arc.endAngle,
  });
  return { entities: [first, second, fillet], affectedIds: [first.id, second.id, fillet.id] };
}
