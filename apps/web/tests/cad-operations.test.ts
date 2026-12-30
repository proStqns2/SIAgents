import { describe, expect, it } from 'vitest';
import type { ArcEntity, CircleEntity, LineEntity } from '@nexus-cad/unified-kernel';
import { chamferEntities, extendEntities, filletEntities, offsetEntities, trimEntities } from '../src/lib/cad-operations';
import { arcSamples } from '../src/lib/entities';
import { layerByCode, makeLine, resetDocument } from './test-utils';

function line(start: { x: number; y: number }, end: { x: number; y: number }): LineEntity {
  const document = resetDocument();
  return makeLine(layerByCode(document), start, end) as LineEntity;
}

describe('opérations géométriques CAO 2D', () => {
  it('crée un offset parallèle sans modifier la ligne source', () => {
    const source = line({ x: 0, y: 0 }, { x: 10, y: 0 });
    const result = offsetEntities([source], 2);
    expect(result.entities[0]).toMatchObject({ kind: 'line', start: { x: 0, y: 2 }, end: { x: 10, y: 2 } });
    expect(result.entities[0]?.id).not.toBe(source.id);
    expect(source.start).toEqual({ x: 0, y: 0 });
  });

  it('ajuste le rayon d’un cercle et refuse un rayon négatif', () => {
    const document = resetDocument();
    const circle = { ...makeLine(layerByCode(document), { x: 0, y: 0 }, { x: 1, y: 0 }), kind: 'circle', center: { x: 0, y: 0 }, radius: 5 } as CircleEntity;
    const result = offsetEntities([circle], 2);
    expect(result.entities[0]).toMatchObject({ kind: 'circle', radius: 7 });
    expect(() => offsetEntities([circle], -6)).toThrow(/rayon résultant/);
  });

  it('prolonge la première ligne jusqu’à la référence', () => {
    const target = line({ x: 0, y: 0 }, { x: 10, y: 0 });
    const boundary = line({ x: 15, y: -5 }, { x: 15, y: 5 });
    const result = extendEntities([target, boundary]);
    expect(result.entities[0]).toMatchObject({ id: target.id, end: { x: 15, y: 0 } });
  });

  it('rogne des deux côtés selon le point keep', () => {
    const target = line({ x: 0, y: 0 }, { x: 10, y: 0 });
    const boundary = line({ x: 5, y: -5 }, { x: 5, y: 5 });
    expect(trimEntities([target, boundary], { x: 0, y: 0 }).entities[0]).toMatchObject({ end: { x: 5, y: 0 } });
    expect(trimEntities([target, boundary], { x: 10, y: 0 }).entities[0]).toMatchObject({ start: { x: 5, y: 0 }, end: { x: 10, y: 0 } });
  });

  it('crée un biseau et deux segments raccourcis', () => {
    const first = line({ x: 0, y: 0 }, { x: 10, y: 0 });
    const second = line({ x: 0, y: 0 }, { x: 0, y: 10 });
    const result = chamferEntities([first, second], 2);
    expect(result.entities[0]).toMatchObject({ start: { x: 2, y: 0 } });
    expect(result.entities[1]).toMatchObject({ start: { x: 0, y: 2 } });
    expect(result.entities[2]).toMatchObject({ kind: 'line', start: { x: 2, y: 0 }, end: { x: 0, y: 2 } });
    expect(result.entities[2]?.id).not.toBe(first.id);
  });

  it('crée un arc tangent intérieur pour un raccord', () => {
    const first = line({ x: 0, y: 0 }, { x: 10, y: 0 });
    const second = line({ x: 0, y: 0 }, { x: 0, y: 10 });
    const result = filletEntities([first, second], 2);
    const arc = result.entities[2] as ArcEntity;
    expect(arc.kind).toBe('arc');
    expect(arc.center).toEqual({ x: 2, y: 2 });
    expect(arc.radius).toBe(2);
    const samples = arcSamples(arc);
    expect(samples.some((point) => Math.hypot(point.x - 2, point.y) < 1e-6)).toBe(true);
    expect(samples.some((point) => Math.hypot(point.x, point.y - 2) < 1e-6)).toBe(true);
    expect(Math.min(...samples.map((point) => Math.hypot(point.x, point.y)))).toBeLessThan(1);
  });

  it('refuse une opération sans la sélection attendue', () => {
    expect(() => extendEntities([])).toThrow(/exactement deux lignes/);
    expect(() => offsetEntities([], 2)).toThrow(/au moins une entité/);
  });
});
