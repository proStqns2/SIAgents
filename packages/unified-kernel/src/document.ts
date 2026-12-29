import { createId } from './ids.js';
import { DEFAULT_UNITS, LAYER_SEEDS } from './constants/layers.js';
import { CadDocumentSchema, type CadDocument } from './schemas/document.js';
import type { Layer } from './schemas/layer.js';

/**
 * Fabrique du document vierge. Les calques ISO sont une structure réelle du
 * document, pas des entités de démonstration : aucun dessin factice n'est
 * injecté dans le viewport.
 */
export function createDefaultDocument(name = 'Assembly.cad'): CadDocument {
  const layers: Layer[] = LAYER_SEEDS.map((seed) => ({
    id: createId('lay'),
    code: seed.code,
    name: seed.name,
    color: seed.color,
    visible: true,
    locked: false,
    lineWeight: seed.lineWeight,
    entityCount: 0,
  }));
  const activeLayer = layers.find((layer) => layer.code === '10') ?? layers[0];
  if (!activeLayer) {
    throw new Error('Le document doit contenir au moins un calque');
  }
  return CadDocumentSchema.parse({
    id: createId('doc'),
    meta: { name, precision: 3, mode: 'engineer', theme: 'dark' },
    units: DEFAULT_UNITS,
    layers,
    entities: [],
    blocks: [],
    activeLayerId: activeLayer.id,
    revision: 0,
    snapshots: [],
  });
}

/** Recalcule les compteurs dénormalisés après toute transaction document. */
export function synchronizeLayerCounts(document: CadDocument): CadDocument {
  const counts = new Map<string, number>();
  for (const entity of document.entities) {
    counts.set(entity.layerId, (counts.get(entity.layerId) ?? 0) + 1);
  }
  return {
    ...document,
    layers: document.layers.map((layer) => ({
      ...layer,
      entityCount: counts.get(layer.id) ?? 0,
    })),
  };
}
