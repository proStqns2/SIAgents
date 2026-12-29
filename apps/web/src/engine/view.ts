import { clamp, type Entity, type Vec2 } from '@nexus-cad/unified-kernel';
import { entityBBox } from '../lib/entities';

export interface ViewTransform {
  center: Vec2;
  /** Pixels à l’unité du document. */
  scale: number;
  width: number;
  height: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export function worldToScreen(point: Vec2, view: ViewTransform): ScreenPoint {
  return {
    x: (point.x - view.center.x) * view.scale + view.width / 2,
    y: view.height / 2 - (point.y - view.center.y) * view.scale,
  };
}

export function screenToWorld(point: ScreenPoint, view: ViewTransform): Vec2 {
  return {
    x: (point.x - view.width / 2) / view.scale + view.center.x,
    y: view.center.y - (point.y - view.height / 2) / view.scale,
  };
}

/** Pas de grille adaptatif, cible environ 80 pixels entre les lignes. */
export function gridSpacing(view: ViewTransform): number {
  const target = 80 / Math.max(view.scale, 1e-6);
  const power = 10 ** Math.floor(Math.log10(Math.max(target, 1e-6)));
  const normalized = target / power;
  const factor = normalized < 1.5 ? 1 : normalized < 3.5 ? 2 : normalized < 7.5 ? 5 : 10;
  return factor * power;
}

export function fitView(entities: readonly Entity[], width: number, height: number): ViewTransform {
  if (entities.length === 0 || width <= 0 || height <= 0) {
    return { center: { x: 0, y: 0 }, scale: 4, width, height };
  }
  let box = entityBBox(entities[0]!);
  for (const entity of entities.slice(1)) {
    const next = entityBBox(entity);
    box = {
      minX: Math.min(box.minX, next.minX),
      minY: Math.min(box.minY, next.minY),
      maxX: Math.max(box.maxX, next.maxX),
      maxY: Math.max(box.maxY, next.maxY),
    };
  }
  const padding = 72;
  const worldWidth = Math.max(box.maxX - box.minX, 1);
  const worldHeight = Math.max(box.maxY - box.minY, 1);
  const scale = clamp(
    Math.min((width - padding * 2) / worldWidth, (height - padding * 2) / worldHeight),
    0.05,
    1000,
  );
  return {
    center: { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 },
    scale,
    width,
    height,
  };
}
