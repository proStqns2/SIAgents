import type { Entity } from '../schemas/primitives.js';
import { add, type Vec2 } from './vec2.js';

/** Translation immuable d'une entité, partageée par le store et le viewport. */
export function translateEntity(entity: Entity, delta: Vec2): Entity {
  switch (entity.kind) {
    case 'line':
      return { ...entity, start: add(entity.start, delta), end: add(entity.end, delta) };
    case 'polyline':
      return { ...entity, points: entity.points.map((point) => add(point, delta)) };
    case 'circle':
    case 'arc':
      return { ...entity, center: add(entity.center, delta) };
    case 'point':
    case 'text':
      return { ...entity, position: add(entity.position, delta) };
  }
}
