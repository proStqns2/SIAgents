import { describe, expect, it } from 'vitest';
import { isAssetPathForProject } from '../src/asset-path.js';

const project = '11111111-1111-4111-8111-111111111111';
const member = '22222222-2222-4222-8222-222222222222';

describe('chemin des assets privés', () => {
  it('accepte uniquement projet/membre/fichier dans le projet autorisé', () => {
    expect(isAssetPathForProject(`${project}/${member}/plan.webp`, project)).toBe(true);
    expect(isAssetPathForProject(`${project}/${member}/plan.webp`, '33333333-3333-4333-8333-333333333333')).toBe(false);
    expect(isAssetPathForProject(`${project}/${member}/nested/plan.webp`, project)).toBe(false);
    expect(isAssetPathForProject(`${project}//plan.webp`, project)).toBe(false);
  });
});
