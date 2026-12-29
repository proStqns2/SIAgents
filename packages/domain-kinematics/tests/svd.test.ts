import { describe, expect, it } from 'vitest';
import { singularValues, svdRank } from '../src/svd';

describe('SVD déterministe', () => {
  it('retrouve les valeurs singulières d’une matrice diagonale', () => {
    expect(singularValues([[3, 0], [0, 1]])).toEqual([3, 1]);
  });

  it('détecte une redondance par le rang et expose les values singulières', () => {
    const result = svdRank([[1, 2], [2, 4], [3, 6]]);
    expect(result.rank).toBe(1);
    expect(result.singularValues).toHaveLength(2);
    expect(result.singularValues[0]).toBeGreaterThan(0);
    expect(result.singularValues[1]).toBeCloseTo(0, 8);
  });

  it('est invariant à l’ordre des lignes', () => {
    const matrix = [[1, 2, 0], [0, 1, 3], [4, 0, 1]];
    expect(svdRank(matrix).singularValues).toEqual(svdRank([...matrix].reverse()).singularValues);
  });

  it('refuse une matrice non rectangulaire', () => {
    expect(() => singularValues([[1, 2], [3]])).toThrow(/rectangulaire/);
  });
});
