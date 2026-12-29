import type { Vec2 } from './vec2.js';

export interface BBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export const emptyBBox = (): BBox => ({
  minX: Number.POSITIVE_INFINITY,
  minY: Number.POSITIVE_INFINITY,
  maxX: Number.NEGATIVE_INFINITY,
  maxY: Number.NEGATIVE_INFINITY,
});

export function bboxFromPoints(points: readonly Vec2[]): BBox {
  let box = emptyBBox();
  for (const p of points) {
    box = union(box, bboxFromPoint(p));
  }
  return box;
}

export function bboxFromPoint(p: Vec2): BBox {
  return { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
}

export function union(a: BBox, b: BBox): BBox {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function expand(box: BBox, margin: number): BBox {
  return {
    minX: box.minX - margin,
    minY: box.minY - margin,
    maxX: box.maxX + margin,
    maxY: box.maxY + margin,
  };
}

export function width(box: BBox): number {
  return box.maxX - box.minX;
}

export function height(box: BBox): number {
  return box.maxY - box.minY;
}

export function center(box: BBox): Vec2 {
  return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
}

export function isEmpty(box: BBox): boolean {
  return box.minX > box.maxX || box.minY > box.maxY;
}

export function containsPoint(box: BBox, p: Vec2): boolean {
  return p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY;
}

export function intersects(a: BBox, b: BBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function area(box: BBox): number {
  return Math.max(0, width(box)) * Math.max(0, height(box));
}
