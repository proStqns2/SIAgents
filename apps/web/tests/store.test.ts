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

  it('édite la géométrie d’une entité avec validation et Undo', () => {
    const document = resetDocument();
    const entity = makeLine(layerByCode(document), { x: 0, y: 0 }, { x: 10, y: 0 });
    useDocumentStore.getState().addEntity(entity);
    const revision = useDocumentStore.getState().document.revision;
    expect(useDocumentStore.getState().updateEntity(entity.id, { start: { x: 2, y: 3 } })).toBe(true);
    expect(useDocumentStore.getState().document.entities[0]).toMatchObject({ start: { x: 2, y: 3 } });
    expect(useDocumentStore.getState().document.revision).toBe(revision + 1);
    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().document.entities[0]).toMatchObject({ start: { x: 0, y: 0 } });
  });

  it('applique un offset réel et sélectionne la nouvelle entité', () => {
    const document = resetDocument();
    const entity = makeLine(layerByCode(document), { x: 0, y: 0 }, { x: 10, y: 0 });
    useDocumentStore.getState().addEntity(entity);
    useDocumentStore.getState().select([entity.id]);
    expect(useDocumentStore.getState().offsetSelected(2)).toBe(true);
    const state = useDocumentStore.getState();
    expect(state.document.entities).toHaveLength(2);
    expect(state.document.entities[1]).toMatchObject({ start: { x: 0, y: 2 }, end: { x: 10, y: 2 } });
    expect(state.selectedEntityIds).toEqual([state.document.entities[1]?.id]);
  });

  it('refuse explicitement une entité sur un calque verrouillé', () => {
    const document = resetDocument();
    const layer = layerByCode(document);
    useDocumentStore.getState().addEntity(makeLine(layer, { x: 0, y: 0 }, { x: 10, y: 0 }));
    useDocumentStore.getState().select([useDocumentStore.getState().document.entities[0]!.id]);
    useDocumentStore.getState().patchLayer(layer.id, { locked: true });
    expect(useDocumentStore.getState().deleteSelected()).toBe(false);
    expect(useDocumentStore.getState().moveSelected(1, 0)).toBe(false);
    expect(useDocumentStore.getState().lastError).toContain('verrouillé');
    expect(useDocumentStore.getState().document.entities).toHaveLength(1);
    expect(useDocumentStore.getState().addEntity(makeLine(layer, { x: 0, y: 0 }, { x: 1, y: 0 }))).toBe(false);
    expect(useDocumentStore.getState().document.entities).toHaveLength(1);
  });
});
