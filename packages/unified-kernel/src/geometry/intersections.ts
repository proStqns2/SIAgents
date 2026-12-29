import { cross, dot, lengthSq, sub, type Vec2 } from './vec2.js';

export interface SegmentIntersection {
  point: Vec2;
  /** Paramètre t sur [p1,p2] dans [0,1]. */
  t: number;
  /** Paramètre u sur [p3,p4] dans [0,1]. */
  u: number;
}

/**
 * Intersection de deux segments. Retourne `null` si les segments ne se
 * croisent pas. Les intersections aux extrémités sont incluses ; les cas
 * colinéaires (superposition) sont ignorés, conformément aux besoins de
 * l'OSNAP de CAO.
 */
export function segmentSegmentIntersection(
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  p4: Vec2,
): SegmentIntersection | null {
  const r = sub(p2, p1);
  const s = sub(p4, p3);
  const denominator = cross(r, s);
  if (Math.abs(denominator) < 1e-12) return null; // parallèles ou colinéaires
  const t = cross(sub(p3, p1), s) / denominator;
  const u = cross(sub(p3, p1), r) / denominator;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return {
    point: { x: p1.x + r.x * t, y: p1.y + r.y * t },
    t: Math.max(0, Math.min(1, t)),
    u: Math.max(0, Math.min(1, u)),
  };
}

export interface CircleIntersection {
  points: Vec2[];
}

/** Intersection d'un segment avec un cercle. */
export function segmentCircleIntersection(
  a: Vec2,
  b: Vec2,
  center: Vec2,
  radius: number,
): CircleIntersection {
  const d = sub(b, a);
  const f = sub(a, center);
  const A = dot(d, d);
  const B = 2 * dot(f, d);
  const C = dot(f, f) - radius * radius;
  const discriminant = B * B - 4 * A * C;
  if (discriminant < 0 || A === 0) return { points: [] };
  const sqrt = Math.sqrt(discriminant);
  const t1 = (-B - sqrt) / (2 * A);
  const t2 = (-B + sqrt) / (2 * A);
  const points: Vec2[] = [];
  for (const t of [t1, t2]) {
    if (t >= -1e-9 && t <= 1 + 1e-9) {
      points.push({ x: a.x + d.x * t, y: a.y + d.y * t });
    }
  }
  return { points };
}

/** Intersection de deux cercles (0, 1 ou 2 points). */
export function circleCircleIntersection(
  c1: Vec2,
  r1: number,
  c2: Vec2,
  r2: number,
): Vec2[] {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const d = Math.hypot(dx, dy);
  if (d > r1 + r2 || d < Math.abs(r1 - r2) || d === 0) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSq = r1 * r1 - a * a;
  if (hSq < 0) return [];
  const h = Math.sqrt(hSq);
  const xm = c1.x + (a * dx) / d;
  const ym = c1.y + (a * dy) / d;
  if (h === 0) return [{ x: xm, y: ym }];
  return [
    { x: xm + (h * dy) / d, y: ym - (h * dx) / d },
    { x: xm - (h * dy) / d, y: ym + (h * dx) / d },
  ];
}

/** Point d'intersection d'une droite (infinie) avec un segment. */
export function lineSegmentIntersection(lineOrigin: Vec2, lineDir: Vec2, a: Vec2, b: Vec2): Vec2 | null {
  const seg = sub(b, a);
  const denominator = cross(lineDir, seg);
  if (Math.abs(denominator) < 1e-12) return null;
  const t = cross(sub(a, lineOrigin), seg) / denominator;
  const u = cross(sub(a, lineOrigin), lineDir) / denominator;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: lineOrigin.x + lineDir.x * t, y: lineOrigin.y + lineDir.y * t };
}

/** Distance d'un point à une droite définie par origine + direction. */
export function pointLineDistance(p: Vec2, origin: Vec2, dir: Vec2): number {
  const lenSq = lengthSq(dir);
  if (lenSq === 0) return Math.hypot(p.x - origin.x, p.y - origin.y);
  return Math.abs(cross(dir, sub(p, origin))) / Math.sqrt(lenSq);
}
