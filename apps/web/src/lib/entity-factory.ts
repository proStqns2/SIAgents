import { EntitySchema, createId, type Entity, type Layer, type Vec2 } from '@nexus-cad/unified-kernel';

function base(layer: Layer) {
  return {
    id: createId('ent'),
    layerId: layer.id,
    color: layer.color,
    lineWeight: layer.lineWeight,
    lineStyle: 'solid' as const,
  };
}

export function createLine(layer: Layer, start: Vec2, end: Vec2): Entity {
  return EntitySchema.parse({ ...base(layer), kind: 'line', start, end });
}

export function createPolyline(layer: Layer, points: Vec2[], closed = false): Entity {
  return EntitySchema.parse({ ...base(layer), kind: 'polyline', points, closed });
}

export function createRectangle(layer: Layer, start: Vec2, end: Vec2): Entity {
  return createPolyline(
    layer,
    [
      start,
      { x: end.x, y: start.y },
      end,
      { x: start.x, y: end.y },
    ],
    true,
  );
}

export function createCircle(layer: Layer, center: Vec2, radius: number): Entity {
  return EntitySchema.parse({ ...base(layer), kind: 'circle', center, radius });
}

export function createArc(
  layer: Layer,
  center: Vec2,
  radius: number,
  startAngle: number,
  endAngle: number,
): Entity {
  return EntitySchema.parse({
    ...base(layer),
    kind: 'arc',
    center,
    radius,
    startAngle,
    endAngle,
  });
}

export function createPoint(layer: Layer, position: Vec2): Entity {
  return EntitySchema.parse({ ...base(layer), kind: 'point', position });
}

export function createText(layer: Layer, position: Vec2, content: string, height = 2.5): Entity {
  return EntitySchema.parse({ ...base(layer), kind: 'text', position, content, height, rotation: 0 });
}
