import {
  EntitySchema,
  createId,
  rotate as rotatePoint,
  translateEntity,
  type Entity,
  type Layer,
  type Vec2,
} from '@nexus-cad/unified-kernel';

export function entityAnchor(entity: Entity): Vec2 {
  switch (entity.kind) {
    case 'line': return { x: (entity.start.x + entity.end.x) / 2, y: (entity.start.y + entity.end.y) / 2 };
    case 'polyline': {
      const total = entity.points.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
      return { x: total.x / entity.points.length, y: total.y / entity.points.length };
    }
    case 'circle':
    case 'arc': return entity.center;
    case 'point':
    case 'text': return entity.position;
  }
}

export function entitiesCenter(entities: Entity[]): Vec2 {
  if (entities.length === 0) return { x: 0, y: 0 };
  const total = entities.reduce((sum, entity) => {
    const anchor = entityAnchor(entity);
    return { x: sum.x + anchor.x, y: sum.y + anchor.y };
  }, { x: 0, y: 0 });
  return { x: total.x / entities.length, y: total.y / entities.length };
}

function mapPoints(entity: Entity, map: (point: Vec2) => Vec2): Entity {
  switch (entity.kind) {
    case 'line': return { ...entity, start: map(entity.start), end: map(entity.end) };
    case 'polyline': return { ...entity, points: entity.points.map(map) };
    case 'circle':
    case 'arc': return { ...entity, center: map(entity.center) };
    case 'point':
    case 'text': return { ...entity, position: map(entity.position) };
  }
}

export function rotateEntity(entity: Entity, angle: number, center: Vec2): Entity {
  const rotated = mapPoints(entity, (point) => rotatePoint(point, angle, center));
  if (rotated.kind === 'arc') return { ...rotated, startAngle: rotated.startAngle + angle, endAngle: rotated.endAngle + angle };
  if (rotated.kind === 'text') return { ...rotated, rotation: rotated.rotation + angle };
  return rotated;
}

export function scaleEntity(entity: Entity, factor: number, center: Vec2): Entity {
  if (!Number.isFinite(factor) || factor <= 0) throw new Error('Le facteur d’échelle doit être strictement positif.');
  const scaled = mapPoints(entity, (point) => ({
    x: center.x + (point.x - center.x) * factor,
    y: center.y + (point.y - center.y) * factor,
  }));
  if (scaled.kind === 'circle' || scaled.kind === 'arc') return { ...scaled, radius: scaled.radius * factor };
  if (scaled.kind === 'text') return { ...scaled, height: scaled.height * factor };
  return scaled;
}

export function mirrorEntity(entity: Entity, axis: 'x' | 'y', center: Vec2): Entity {
  const mirrored = mapPoints(entity, (point) => axis === 'x'
    ? { x: 2 * center.x - point.x, y: point.y }
    : { x: point.x, y: 2 * center.y - point.y });
  if (mirrored.kind === 'arc') {
    return axis === 'x'
      ? { ...mirrored, startAngle: Math.PI - mirrored.endAngle, endAngle: Math.PI - mirrored.startAngle }
      : { ...mirrored, startAngle: -mirrored.endAngle, endAngle: -mirrored.startAngle };
  }
  if (mirrored.kind === 'text') return { ...mirrored, rotation: -mirrored.rotation };
  return mirrored;
}

/** Clone une entité avec un nouvel identifiant et, si nécessaire, un nouveau calque. */
export function cloneEntity(entity: Entity, layer: Layer, transform?: (entity: Entity) => Entity): Entity {
  const source = transform ? transform(entity) : entity;
  return EntitySchema.parse({
    ...source,
    id: createId('ent'),
    layerId: layer.id,
    color: layer.color,
    lineWeight: layer.lineWeight,
  });
}

export function translateClone(entity: Entity, layer: Layer, delta: Vec2): Entity {
  return cloneEntity(entity, layer, (source) => translateEntity(source, delta));
}
