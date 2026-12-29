import { describe, expect, it } from 'vitest';
import {
  bboxFromPoints,
  circleCircleIntersection,
  closestPointOnSegment,
  distance,
  segmentCircleIntersection,
  segmentSegmentIntersection,
} from '../src/index';

describe('géométrie déterministe', () => {
  it('calcule les opérations vectorielles de base', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(closestPointOnSegment({ x: 5, y: 2 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toEqual({
      x: 5,
      y: 0,
    });
  });

  it('détecte une intersection de segments', () => {
    const hit = segmentSegmentIntersection(
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 10, y: 0 },
    );
    expect(hit?.point.x).toBeCloseTo(5);
    expect(hit?.point.y).toBeCloseTo(5);
  });

  it('retourne les intersections cercle-segment et cercle-cercle', () => {
    const segmentHit = segmentCircleIntersection(
      { x: -2, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 0 },
      1,
    );
    expect(segmentHit.points).toHaveLength(2);
    expect(circleCircleIntersection({ x: 0, y: 0 }, 1, { x: 1, y: 0 }, 1)).toHaveLength(2);
  });

  it('construit une boîte englobante', () => {
    expect(bboxFromPoints([{ x: -2, y: 3 }, { x: 4, y: -1 }])).toEqual({
      minX: -2,
      minY: -1,
      maxX: 4,
      maxY: 3,
    });
  });
});
