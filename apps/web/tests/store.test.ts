import { describe, expect, it } from 'vitest';
import { useDocumentStore } from '../src/store/document-store';
import { layerByCode, makeLine, resetDocument } from './test-utils';

describe('transactions du document', () => {
  it('valide une ajout, synchronise le calque et fait Undo/Redo', () => {
    const document = resetDocument();
    const layer = layerByCode(document);
    const entity = makeLine(layer, { x: 0, y: 0 }, { x: 10, y: 0 });
    expect(useDocumentStore.getState().addEntity(entity)).toBe(true);
    const state = useDocumentStore.getState();
    expect(state.document.revision).toBe(1);
    expect(state.document.entities).toHaveLength(1);
    expect(state.document.layers.find((item) => item.id === layer.id)?.entityCount).toBe(1);

    state.undo();
    expect(useDocumentStore.getState().document.entities).toHaveLength(0);
    expect(useDocumentStore.getState().document.revision).toBe(0);
    useDocumentStore.getState().redo();
    expect(useDocumentStore.getState().document.entities).toHaveLength(1);
    expect(useDocumentStore.getState().document.revision).toBe(1);
  });

  it('refuse explicitement une entité sur un calque verrouillé', () => {
    const document = resetDocument();
    const layer = layerByCode(document);
    useDocumentStore.getState().patchLayer(layer.id, { locked: true });
    const entity = makeLine(layer, { x: 0, y: 0 }, { x: 10, y: 0 });
    expect(useDocumentStore.getState().addEntity(entity)).toBe(false);
    expect(useDocumentStore.getState().lastError).toContain('verrouillé');
    expect(useDocumentStore.getState().document.entities).toHaveLength(0);
  });
});
