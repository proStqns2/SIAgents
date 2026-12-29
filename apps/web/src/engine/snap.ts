import {
  circleCircleIntersection,
  closestPointOnSegment,
  cross,
  distance,
  dot,
  normalizeAngle,
  segmentCircleIntersection,
  segmentSegmentIntersection,
  sub,
  type Entity,
  type Vec2,
} from '@nexus-cad/unified-kernel';
import { SpatialIndex } from './spatial-index';
import {
  angleInArc,
  arcEnd,
  arcStart,
  closestPointOnEntity,
  entitySegments,
} from '../lib/entities';

export const OSNAP_MODES = [
  'endpoint',
  'midpoint',
  'intersection',
  'apparent-intersection',
  'extension',
  'center',
  'node',
  'quadrant',
  'perpendicular',
  'tangent',
  'nearest',
  'parallel',
] as const;

export type OsnapMode = (typeof OSNAP_MODES)[number];

export const OSNAP_LABELS: Record<OsnapMode, string> = {
  endpoint: 'Endpoint',
  midpoint: 'Midpoint',
  intersection: 'Intersection',
  'apparent-intersection': 'Apparent Intersection',
  extension: 'Extension',
  center: 'Geometric Center',
  node: 'Node',
  quadrant: 'Quadrant',
  perpendicular: 'Perpendicular',
  tangent: 'Tangent',
  nearest: 'Nearest',
  parallel: 'Parallel',
};

export type SnapMarker =
  | 'endpoint'
  | 'midpoint'
  | 'intersection'
  | 'center'
  | 'node'
  | 'quadrant'
  | 'perpendicular'
  | 'tangent'
  | 'nearest'
  | 'extension'
  | 'parallel';

export interface SnapResult {
  point: Vec2;
  marker: SnapMarker;
  entityIds: string[];
}

interface Candidate {
  point: Vec2;
  marker: SnapMarker;
  entityIds: string[];
  distance: number;
}

const MARKER_PRIORITY: Record<SnapMarker, number> = {
  endpoint: 0,
  midpoint: 1,
  intersection: 2,
  center: 3,
  node: 4,
  quadrant: 5,
  perpendicular: 6,
  tangent: 7,
  nearest: 8,
  extension: 9,
  parallel: 10,
};

function infiniteLineIntersection(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): Vec2 | null {
  const d1 = sub(p2, p1);
  const d2 = sub(p4, p3);
  const denom = cross(d1, d2);
  if (Math.abs(denom) < 1e-12) return null;
  const t = cross(sub(p3, p1), d2) / denom;
  return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
}

/**
 * Calcule le point d'accroche OSNAP le plus proche du curseur.
 * Aucun LLM n'intervient ici : c'est un calcul géométrique déterministe.
 */
export interface SnapOptions {
  index?: SpatialIndex;
  /** Point de départ de la commande en cours pour Parallel. */
  parallelFrom?: Vec2;
  /** Entité de référence sélectionnée pour Parallel. */
  parallelReference?: Entity;
}

export function computeSnap(
  point: Vec2,
  entities: readonly Entity[],
  modes: ReadonlySet<OsnapMode>,
  scale: number,
  options: SnapOptions = {},
): SnapResult | null {
  const pickRadius = 12 / Math.max(scale, 1e-6);
  const spatialIndex = options.index ?? new SpatialIndex(entities, Math.max(pickRadius * 4, 8));
  const nearby = spatialIndex.queryRadius(point, pickRadius * 6);
  const candidates: Candidate[] = [];

  const enabled = (mode: OsnapMode) => modes.has(mode);

  const push = (candidate: Omit<Candidate, 'distance'>) => {
    const d = distance(point, candidate.point);
    if (d <= pickRadius) candidates.push({ ...candidate, distance: d });
  };

  // ── Accroches propres à une entité ────────────────────────────────────────
  for (const entity of nearby) {
    switch (entity.kind) {
      case 'line': {
        if (enabled('endpoint')) {
          push({ point: entity.start, marker: 'endpoint', entityIds: [entity.id] });
          push({ point: entity.end, marker: 'endpoint', entityIds: [entity.id] });
        }
        if (enabled('midpoint')) {
          push({
            point: {
              x: (entity.start.x + entity.end.x) / 2,
              y: (entity.start.y + entity.end.y) / 2,
            },
            marker: 'midpoint',
            entityIds: [entity.id],
          });
        }
        if (enabled('perpendicular') || enabled('nearest')) {
          const foot = closestPointOnSegment(point, entity.start, entity.end);
          const t = dot(sub(foot, entity.start), sub(entity.end, entity.start));
          const lenSq = dot(sub(entity.end, entity.start), sub(entity.end, entity.start));
          const param = lenSq === 0 ? 0 : t / lenSq;
          if (param > 1e-6 && param < 1 - 1e-6 && enabled('perpendicular')) {
            push({ point: foot, marker: 'perpendicular', entityIds: [entity.id] });
          }
          if (enabled('nearest')) push({ point: foot, marker: 'nearest', entityIds: [entity.id] });
        }
        if (enabled('extension')) {
          const dir = sub(entity.end, entity.start);
          const lenSq = dot(dir, dir);
          if (lenSq > 0) {
            const t = dot(sub(point, entity.start), dir) / lenSq;
            if (t < -1e-6 || t > 1 + 1e-6) {
              push({
                point: {
                  x: entity.start.x + dir.x * t,
                  y: entity.start.y + dir.y * t,
                },
                marker: 'extension',
                entityIds: [entity.id],
              });
            }
          }
        }
        break;
      }
      case 'polyline': {
        for (let i = 0; i < entity.points.length; i += 1) {
          const p = entity.points[i]!;
          if (enabled('endpoint')) push({ point: p, marker: 'endpoint', entityIds: [entity.id] });
          if (i > 0) {
            const prev = entity.points[i - 1]!;
            if (enabled('midpoint')) {
              push({
                point: { x: (prev.x + p.x) / 2, y: (prev.y + p.y) / 2 },
                marker: 'midpoint',
                entityIds: [entity.id],
              });
            }
            if (enabled('perpendicular') || enabled('nearest')) {
              const foot = closestPointOnSegment(point, prev, p);
              if (enabled('nearest')) push({ point: foot, marker: 'nearest', entityIds: [entity.id] });
              else push({ point: foot, marker: 'perpendicular', entityIds: [entity.id] });
            }
            if (enabled('extension')) {
              const dir = sub(p, prev);
              const lenSq = dot(dir, dir);
              if (lenSq > 0) {
                const t = dot(sub(point, prev), dir) / lenSq;
                if (t < -1e-6 || t > 1 + 1e-6) {
                  push({
                    point: { x: prev.x + dir.x * t, y: prev.y + dir.y * t },
                    marker: 'extension',
                    entityIds: [entity.id],
                  });
                }
              }
            }
          }
        }
        break;
      }
      case 'circle': {
        if (enabled('center')) push({ point: entity.center, marker: 'center', entityIds: [entity.id] });
        if (enabled('quadrant')) {
          for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
            push({
              point: {
                x: entity.center.x + entity.radius * Math.cos(angle),
                y: entity.center.y + entity.radius * Math.sin(angle),
              },
              marker: 'quadrant',
              entityIds: [entity.id],
            });
          }
        }
        if (enabled('nearest')) {
          push({ point: closestPointOnEntity(point, entity), marker: 'nearest', entityIds: [entity.id] });
        }
        if (enabled('tangent')) {
          const d = distance(point, entity.center);
          if (d > entity.radius * 1.001) {
            const baseAngle = Math.atan2(point.y - entity.center.y, point.x - entity.center.x);
            const offset = Math.acos(entity.radius / d);
            for (const sign of [1, -1]) {
              const a = baseAngle + sign * offset;
              push({
                point: {
                  x: entity.center.x + entity.radius * Math.cos(a),
                  y: entity.center.y + entity.radius * Math.sin(a),
                },
                marker: 'tangent',
                entityIds: [entity.id],
              });
            }
          }
        }
        if (enabled('perpendicular')) {
          push({ point: closestPointOnEntity(point, entity), marker: 'perpendicular', entityIds: [entity.id] });
        }
        break;
      }
      case 'arc': {
        if (enabled('endpoint')) {
          push({ point: arcStart(entity), marker: 'endpoint', entityIds: [entity.id] });
          push({ point: arcEnd(entity), marker: 'endpoint', entityIds: [entity.id] });
        }
        if (enabled('center')) push({ point: entity.center, marker: 'center', entityIds: [entity.id] });
        if (enabled('midpoint')) {
          const mid = (normalizeAngle(entity.startAngle) + normalizeAngle(entity.endAngle)) / 2;
          push({
            point: {
              x: entity.center.x + entity.radius * Math.cos(mid),
              y: entity.center.y + entity.radius * Math.sin(mid),
            },
            marker: 'midpoint',
            entityIds: [entity.id],
          });
        }
        if (enabled('quadrant')) {
          for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
            if (angleInArc(angle, entity)) {
              push({
                point: {
                  x: entity.center.x + entity.radius * Math.cos(angle),
                  y: entity.center.y + entity.radius * Math.sin(angle),
                },
                marker: 'quadrant',
                entityIds: [entity.id],
              });
            }
          }
        }
        if (enabled('nearest')) {
          push({ point: closestPointOnEntity(point, entity), marker: 'nearest', entityIds: [entity.id] });
        }
        break;
      }
      case 'point': {
        if (enabled('node')) push({ point: entity.position, marker: 'node', entityIds: [entity.id] });
        if (enabled('nearest')) push({ point: entity.position, marker: 'nearest', entityIds: [entity.id] });
        break;
      }
      case 'text': {
        if (enabled('node')) push({ point: entity.position, marker: 'node', entityIds: [entity.id] });
        if (enabled('nearest')) push({ point: entity.position, marker: 'nearest', entityIds: [entity.id] });
        break;
      }
    }
  }

  // ── Intersections entre entités proches ──────────────────────────────────
  if (enabled('intersection') || enabled('apparent-intersection')) {
    const count = nearby.length;
    for (let i = 0; i < count; i += 1) {
      const a = nearby[i]!;
      for (let j = i + 1; j < count; j += 1) {
        const b = nearby[j]!;
        const aSegments = entitySegments(a);
        const bSegments = entitySegments(b);
        for (const [a1, a2] of aSegments) {
          for (const [b1, b2] of bSegments) {
            if (enabled('intersection')) {
              const hit = segmentSegmentIntersection(a1, a2, b1, b2);
              if (hit) {
                push({ point: hit.point, marker: 'intersection', entityIds: [a.id, b.id] });
              }
            }
            if (enabled('apparent-intersection')) {
              const hit = infiniteLineIntersection(a1, a2, b1, b2);
              if (hit) {
                push({ point: hit, marker: 'intersection', entityIds: [a.id, b.id] });
              }
            }
          }
        }
        if (a.kind === 'circle' && b.kind === 'circle') {
          for (const p of circleCircleIntersection(a.center, a.radius, b.center, b.radius)) {
            push({ point: p, marker: 'intersection', entityIds: [a.id, b.id] });
          }
        }
        if (a.kind === 'circle' && bSegments.length > 0) {
          for (const [b1, b2] of bSegments) {
            for (const p of segmentCircleIntersection(b1, b2, a.center, a.radius).points) {
              push({ point: p, marker: 'intersection', entityIds: [a.id, b.id] });
            }
          }
        }
        if (b.kind === 'circle' && aSegments.length > 0) {
          for (const [a1, a2] of aSegments) {
            for (const p of segmentCircleIntersection(a1, a2, b.center, b.radius).points) {
              push({ point: p, marker: 'intersection', entityIds: [a.id, b.id] });
            }
          }
        }
      }
    }
  }

  // Parallel : intersection du rayon issu du point de départ, parallèle à
  // l'entité de référence, avec les segments cibles. Sans référence explicite,
  // ce mode ne produit aucun point inventé.
  if (enabled('parallel') && options.parallelFrom && options.parallelReference) {
    const referenceSegments = entitySegments(options.parallelReference);
    const reference = referenceSegments.find(([a, b]) => distance(a, b) > 1e-9);
    if (reference) {
      const direction = sub(reference[1], reference[0]);
      const from = options.parallelFrom;
      for (const entity of nearby) {
        for (const [a, b] of entitySegments(entity)) {
          const target = sub(b, a);
          const denominator = cross(direction, target);
          if (Math.abs(denominator) < 1e-12) continue;
          const t = cross(sub(a, from), target) / denominator;
          const u = cross(sub(a, from), direction) / denominator;
          if (t >= -1e-9 && u >= -1e-9 && u <= 1 + 1e-9) {
            push({
              point: { x: from.x + direction.x * t, y: from.y + direction.y * t },
              marker: 'parallel',
              entityIds: [options.parallelReference.id, entity.id],
            });
          }
        }
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.distance !== b.distance) return a.distance - b.distance;
    return MARKER_PRIORITY[a.marker] - MARKER_PRIORITY[b.marker];
  });

  const best = candidates[0]!;
  return { point: best.point, marker: best.marker, entityIds: best.entityIds };
}
