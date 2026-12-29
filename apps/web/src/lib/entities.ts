import {
  bboxFromPoints,
  closestPointOnSegment,
  distance,
  distanceToSegment,
  normalizeAngle,
  type BBox,
  type Entity,
  type Vec2,
} from '@nexus-cad/unified-kernel';

/** Boîte englobante d'une entité, utilisée par l'index spatial et le zoom. */
export function entityBBox(entity: Entity): BBox {
  switch (entity.kind) {
    case 'line':
      return bboxFromPoints([entity.start, entity.end]);
    case 'polyline':
      return bboxFromPoints(entity.points);
    case 'circle':
      return {
        minX: entity.center.x - entity.radius,
        minY: entity.center.y - entity.radius,
        maxX: entity.center.x + entity.radius,
        maxY: entity.center.y + entity.radius,
      };
    case 'arc': {
      const points: Vec2[] = [arcStart(entity), arcEnd(entity)];
      for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        if (angleInArc(angle, entity)) {
          points.push({
            x: entity.center.x + entity.radius * Math.cos(angle),
            y: entity.center.y + entity.radius * Math.sin(angle),
          });
        }
      }
      return bboxFromPoints(points);
    }
    case 'point':
      return bboxFromPoints([entity.position]);
    case 'text':
      return {
        minX: entity.position.x,
        minY: entity.position.y,
        maxX: entity.position.x + entity.content.length * entity.height * 0.6,
        maxY: entity.position.y + entity.height,
      };
  }
}

export function arcStart(entity: Extract<Entity, { kind: 'arc' }>): Vec2 {
  return {
    x: entity.center.x + entity.radius * Math.cos(entity.startAngle),
    y: entity.center.y + entity.radius * Math.sin(entity.startAngle),
  };
}

export function arcEnd(entity: Extract<Entity, { kind: 'arc' }>): Vec2 {
  return {
    x: entity.center.x + entity.radius * Math.cos(entity.endAngle),
    y: entity.center.y + entity.radius * Math.sin(entity.endAngle),
  };
}

/** Échantillonne l'arc pour le rendu et les tests de distance. */
export function arcSamples(entity: Extract<Entity, { kind: 'arc' }>, maxSegments = 64): Vec2[] {
  const start = normalizeAngle(entity.startAngle);
  let sweep = normalizeAngle(entity.endAngle) - start;
  if (sweep <= 0) sweep += Math.PI * 2;
  const segments = Math.max(2, Math.min(maxSegments, Math.ceil((sweep / (Math.PI / 2)) * 8)));
  const points: Vec2[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = start + (sweep * i) / segments;
    points.push({
      x: entity.center.x + entity.radius * Math.cos(a),
      y: entity.center.y + entity.radius * Math.sin(a),
    });
  }
  return points;
}

export function angleInArc(angle: number, entity: Extract<Entity, { kind: 'arc' }>): boolean {
  const start = normalizeAngle(entity.startAngle);
  let sweep = normalizeAngle(entity.endAngle) - start;
  if (sweep <= 0) sweep += Math.PI * 2;
  const a = normalizeAngle(angle) - start;
  const rel = normalizeAngle(a);
  return rel <= sweep + 1e-9;
}

/** Distance du point à l'entité (pour le pickbox). */
export function distanceToEntity(point: Vec2, entity: Entity): number {
  switch (entity.kind) {
    case 'line':
      return distanceToSegment(point, entity.start, entity.end);
    case 'polyline': {
      let best = Number.POSITIVE_INFINITY;
      for (let i = 1; i < entity.points.length; i += 1) {
        const d = distanceToSegment(point, entity.points[i - 1]!, entity.points[i]!);
        if (d < best) best = d;
      }
      if (entity.closed && entity.points.length > 2) {
        const d = distanceToSegment(
          point,
          entity.points[entity.points.length - 1]!,
          entity.points[0]!,
        );
        if (d < best) best = d;
      }
      return best;
    }
    case 'circle':
      return Math.abs(distance(point, entity.center) - entity.radius);
    case 'arc': {
      const samples = arcSamples(entity);
      let best = Number.POSITIVE_INFINITY;
      for (let i = 1; i < samples.length; i += 1) {
        const d = distanceToSegment(point, samples[i - 1]!, samples[i]!);
        if (d < best) best = d;
      }
      return best;
    }
    case 'point':
      return distance(point, entity.position);
    case 'text': {
      const box = entityBBox(entity);
      const cx = Math.max(box.minX, Math.min(point.x, box.maxX));
      const cy = Math.max(box.minY, Math.min(point.y, box.maxY));
      return distance(point, { x: cx, y: cy });
    }
  }
}

/** Point le plus proche sur l'entité (pour l'OSNAP « nearest »). */
export function closestPointOnEntity(point: Vec2, entity: Entity): Vec2 {
  switch (entity.kind) {
    case 'line':
      return closestPointOnSegment(point, entity.start, entity.end);
    case 'polyline': {
      let best = entity.points[0]!;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = 1; i < entity.points.length; i += 1) {
        const c = closestPointOnSegment(point, entity.points[i - 1]!, entity.points[i]!);
        const d = distance(point, c);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (entity.closed && entity.points.length > 2) {
        const c = closestPointOnSegment(
          point,
          entity.points[entity.points.length - 1]!,
          entity.points[0]!,
        );
        const d = distance(point, c);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      return best;
    }
    case 'circle': {
      const dx = point.x - entity.center.x;
      const dy = point.y - entity.center.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) return { x: entity.center.x + entity.radius, y: entity.center.y };
      return {
        x: entity.center.x + (dx / len) * entity.radius,
        y: entity.center.y + (dy / len) * entity.radius,
      };
    }
    case 'arc': {
      const samples = arcSamples(entity);
      let best = samples[0]!;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = 1; i < samples.length; i += 1) {
        const c = closestPointOnSegment(point, samples[i - 1]!, samples[i]!);
        const d = distance(point, c);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      return best;
    }
    case 'point':
      return entity.position;
    case 'text':
      return entity.position;
  }
}

/** Extrait les segments d'une entité (intersections / rendu simplifié). */
export function entitySegments(entity: Entity): Array<[Vec2, Vec2]> {
  switch (entity.kind) {
    case 'line':
      return [[entity.start, entity.end]];
    case 'polyline': {
      const segments: Array<[Vec2, Vec2]> = [];
      for (let i = 1; i < entity.points.length; i += 1) {
        segments.push([entity.points[i - 1]!, entity.points[i]!]);
      }
      if (entity.closed && entity.points.length > 2) {
        segments.push([entity.points[entity.points.length - 1]!, entity.points[0]!]);
      }
      return segments;
    }
    case 'arc': {
      const samples = arcSamples(entity);
      return samples.slice(1).map((p, i) => [samples[i]!, p]);
    }
    default:
      return [];
  }
}
