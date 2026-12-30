import { describe, expect, it } from 'vitest';
import {
  EngineeringBlueprintSchema,
  EngineeringRequestSchema,
} from '../src/schemas/engineering-blueprint';

const cadBlueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'cad3d',
  title: 'Fixture de test',
  units: 'mm',
  assumptions: [],
  cad3d: {
    codeLang: 'jscad',
    sourceCode: 'function main(params) { return params; }',
    parameters: [],
    material: {
      albedo: '#808080',
      metalness: 0.2,
      roughness: 0.5,
      density: 7800,
    },
  },
} as const;

describe('EngineeringBlueprintSchema', () => {
  it('accepte un blueprint CAD strict valide', () => {
    expect(EngineeringBlueprintSchema.safeParse(cadBlueprint).success).toBe(true);
  });

  it('refuse une section qui ne correspond pas au domaine', () => {
    const result = EngineeringBlueprintSchema.safeParse({
      ...cadBlueprint,
      electronics: { nodes: [{ id: '0' }], components: [], probes: [], analysisType: 'dc' },
    });
    expect(result.success).toBe(false);
  });

  it('exige le nœud de masse 0 dans une netlist', () => {
    const result = EngineeringBlueprintSchema.safeParse({
      schemaVersion: 'nexus.engineering-blueprint/v1',
      domain: 'electronics',
      title: 'Fixture de test',
      units: 'SI',
      assumptions: [],
      electronics: {
        nodes: [{ id: '1' }],
        components: [],
        probes: [],
        analysisType: 'dc',
      },
    });
    expect(result.success).toBe(false);
  });
});

describe('EngineeringRequestSchema', () => {
  it('accepte le fournisseur et l’historique du chat 3D avec des limites strictes', () => {
    const result = EngineeringRequestSchema.safeParse({
      prompt: 'Ajoute un chanfrein',
      domain: 'cad3d',
      provider: 'huggingface',
      history: [
        { role: 'user', content: 'Crée un support' },
        { role: 'assistant', content: 'Proposition en attente' },
      ],
    });
    expect(result.success).toBe(true);
    expect(EngineeringRequestSchema.safeParse({
      prompt: 'Fixture', domain: 'cad3d', provider: 'unknown',
    }).success).toBe(false);
    expect(EngineeringRequestSchema.safeParse({
      prompt: 'Fixture', domain: 'cad3d', history: [{ role: 'system', content: 'invalide' }],
    }).success).toBe(false);
  });

  it('refuse une image sans type MIME ou une base64 incomplete', () => {
    expect(EngineeringRequestSchema.safeParse({
      prompt: 'Fixture',
      domain: 'cad3d',
      imageBase64: 'AAAA',
    }).success).toBe(false);
    expect(EngineeringRequestSchema.safeParse({
      prompt: 'Fixture',
      domain: 'cad3d',
      imageBase64: 'AAA',
      imageMimeType: 'image/png',
    }).success).toBe(false);
  });
});
