import { describe, expect, it } from 'vitest';
import { computeSnap } from '../src/engine/snap';
import { SpatialIndex } from '../src/engine/spatial-index';
import { layerByCode, makeLine, resetDocument } from './test-utils';

describe('index spatial et OSNAP', () => {
  it('retrouve une entité très étendue hors de sa cellule centrale', () => {
    const document = resetDocument();
    const layer = layerByCode(document);
    const huge = makeLine(layer, { x: -100000, y: 0 }, { x: 100000, y: 0 });
    const index = new SpatialIndex([huge], 16);
    expect(index.queryRadius({ x: 99999, y: 0 }, 2)).toContain(huge);
    expect(index.size).toBe(1);
  });

  it('calcule l’intersection de deux segments sans données simulées', () => {
    const document = resetDocument();
    const layer = layerByCode(document);
    const first = makeLine(layer, { x: 0, y: 0 }, { x: 10, y: 10 });
    const second = makeLine(layer, { x: 0, y: 10 }, { x: 10, y: 0 });
    const snap = computeSnap({ x: 5, y: 5 }, [first, second], new Set(['intersection']), 1);
    expect(snap?.marker).toBe('intersection');
    expect(snap?.point.x).toBeCloseTo(5);
    expect(snap?.point.y).toBeCloseTo(5);
  });
});
