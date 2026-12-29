import { describe, expect, it } from 'vitest';
import {
  CadDocumentSchema,
  EngineeringModelIRSchema,
  createDefaultDocument,
  createId,
} from '../src/index';

describe('contrats du document et de l’IR', () => {
  it('crée six calques ISO normalisés dans un document vierge', () => {
    const document = createDefaultDocument('Assembly.cad');
    expect(document.layers.map((layer) => layer.code)).toEqual([
      '01', '10', '20', '30', '35', '42',
    ]);
    expect(document.entities).toEqual([]);
    expect(document.blocks).toEqual([]);
    expect(document.snapshots).toEqual([]);
    expect(document.meta).toEqual({ name: 'Assembly.cad', precision: 3, mode: 'engineer', theme: 'dark' });
    expect(document.layers.some((layer) => layer.id === document.activeLayerId)).toBe(true);
    expect(CadDocumentSchema.safeParse(document).success).toBe(true);
  });

  it('rejette une coordonnée non finie au lieu de l’inventer', () => {
    const document = createDefaultDocument();
    const layer = document.layers[0]!;
    const invalid = CadDocumentSchema.safeParse({
      ...document,
      entities: [{
        id: createId('ent'),
        layerId: layer.id,
        color: layer.color,
        lineWeight: layer.lineWeight,
        lineStyle: 'solid',
        kind: 'line',
        start: { x: Number.NaN, y: 0 },
        end: { x: 10, y: 0 },
      }],
    });
    expect(invalid.success).toBe(false);
  });

  it('valide le versionnement et la forme paramétrique de l’IR', () => {
    const ir = {
      schemaVersion: 'nexus.ir/v1',
      domain: 'mechanical',
      correlationId: 'corr_test',
      producer: 'test-runner',
      primitives: [],
      constraints: [],
      assumptions: [],
    };
    expect(EngineeringModelIRSchema.safeParse(ir).success).toBe(true);
    expect(EngineeringModelIRSchema.safeParse({ ...ir, schemaVersion: 'other' }).success).toBe(false);
    expect(EngineeringModelIRSchema.safeParse({
      ...ir,
      primitives: [{ ref: 'coordonnée_libre', operation: 'create_line', parameters: [], layerCode: '10' }],
    }).success).toBe(false);
  });
});
