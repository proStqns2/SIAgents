import { describe, expect, it } from 'vitest';
import { VersionSchema } from '@nexus-cad/unified-kernel';
import { getVersionMetadata } from '../src/build-metadata';

describe('canari de version', () => {
  it('retourne toujours un contrat complet, sans valeur inventée', () => {
    const metadata = getVersionMetadata();
    expect(VersionSchema.safeParse(metadata).success).toBe(true);
    expect(metadata.build.length).toBeGreaterThan(0);
    expect(metadata.env.length).toBeGreaterThan(0);
  });
});
