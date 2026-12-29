import { createDefaultDocument, createId, type CadDocument, type Entity, type Layer, type Vec2 } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../src/store/document-store';

export function makeLine(layer: Layer, start: Vec2, end: Vec2): Entity {
  return {
    id: createId('ent'),
    layerId: layer.id,
    color: layer.color,
    lineWeight: layer.lineWeight,
    lineStyle: 'solid',
    kind: 'line',
    start,
    end,
  };
}

export function resetDocument(): CadDocument {
  const document = createDefaultDocument('Test.cad');
  const replaced = useDocumentStore.getState().replaceDocument(document);
  if (!replaced) throw new Error('Impossible de réinitialiser le document de test');
  useDocumentStore.setState({
    past: [],
    future: [],
    selectedEntityIds: [],
    activeTool: 'select',
    lastError: null,
  });
  return useDocumentStore.getState().document;
}

export function layerByCode(document: CadDocument, code = '10'): Layer {
  const layer = document.layers.find((item) => item.code === code);
  if (!layer) throw new Error(`Calque de test ${code} introuvable`);
  return layer;
}
