import { produce } from 'immer';
import { create } from 'zustand';
import {
  CadDocumentSchema,
  EntitySchema,
  LayerPatchSchema,
  LayerSchema,
  createDefaultDocument,
  createId,
  synchronizeLayerCounts,
  translateEntity,
  type CadDocument,
  type Entity,
  type Layer,
  type LayerPatch,
  type Vec2,
} from '@nexus-cad/unified-kernel';
import {
  entitiesCenter,
  mirrorEntity,
  rotateEntity,
  scaleEntity,
  translateClone,
} from '../lib/entity-transforms';
import {
  chamferEntities,
  extendEntities,
  filletEntities,
  offsetEntities,
  trimEntities,
  type CadOperationResult,
} from '../lib/cad-operations';

export type ToolName =
  | 'select'
  | 'pan'
  | 'zoom'
  | 'line'
  | 'polyline'
  | 'circle'
  | 'arc'
  | 'rect'
  | 'point'
  | 'text'
  | 'move';

type CadMaterial = NonNullable<NonNullable<CadDocument['engineeringBlueprint']>['cad3d']>['material'];

interface DocumentState {
  document: CadDocument;
  past: CadDocument[];
  future: CadDocument[];
  selectedEntityIds: string[];
  activeTool: ToolName;
  lastError: string | null;
  setTool: (tool: ToolName) => void;
  select: (ids: string[]) => void;
  commit: (label: string, recipe: (document: CadDocument) => void) => boolean;
  addEntity: (entity: Entity) => boolean;
  updateEntity: (id: string, patch: Partial<Entity>) => boolean;
  deleteSelected: () => boolean;
  moveSelected: (dx: number, dy: number) => boolean;
  copySelected: (dx: number, dy: number) => boolean;
  rotateSelected: (angle: number, center?: Vec2) => boolean;
  scaleSelected: (factor: number, center?: Vec2) => boolean;
  mirrorSelected: (axis: 'x' | 'y') => boolean;
  offsetSelected: (distance: number) => boolean;
  trimSelected: (keep?: Vec2) => boolean;
  extendSelected: () => boolean;
  filletSelected: (radius: number) => boolean;
  chamferSelected: (distance: number) => boolean;
  createBlockFromSelection: (name: string) => boolean;
  insertBlock: (blockId: string, position?: Vec2) => boolean;
  importAssembly: (source: CadDocument, offset?: Vec2) => boolean;
  updateEngineeringMaterial: (patch: Partial<CadMaterial>) => boolean;
  addLayer: (input: Omit<Layer, 'id' | 'entityCount'>) => boolean;
  patchLayer: (id: string, patch: LayerPatch) => boolean;
  setActiveLayer: (id: string) => void;
  replaceDocument: (document: CadDocument) => boolean;
  undo: () => void;
  redo: () => void;
  clearError: () => void;
}

const initialDocument = createDefaultDocument();

function validationMessage(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  const first = error.issues[0];
  return first ? `${String(first.path.join('.')) || 'document'} : ${first.message}` : 'Document invalide';
}

/**
 * Store Zustand + Immer. Chaque modification de géométrie est une transaction
 * validée par Zod : une seule révision est incrémentée et un instantané est
 * empilé pour Undo/Redo. Les erreurs de validation sont exposées, jamais
 * avalées.
 */
export const useDocumentStore = create<DocumentState>((set, get) => {
  const applyOperation = (label: string, operation: (selected: Entity[]) => CadOperationResult): boolean => {
    const state = get();
    const selected = state.document.entities.filter((entity) => state.selectedEntityIds.includes(entity.id));
    const locked = selected.find((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked);
    if (locked) {
      const layer = state.document.layers.find((item) => item.id === locked.layerId);
      set({ lastError: `Calque ${layer?.code ?? 'inconnu'} verrouillé` });
      return false;
    }
    try {
      const outcome = operation(selected);
      const ok = get().commit(label, (document) => {
        for (const entity of outcome.entities) {
          const index = document.entities.findIndex((item) => item.id === entity.id);
          if (index >= 0) document.entities[index] = entity;
          else document.entities.push(entity);
        }
      });
      if (ok) set({ selectedEntityIds: outcome.affectedIds });
      return ok;
    } catch (error) {
      set({ lastError: error instanceof Error ? error.message : 'Opération géométrique refusée' });
      return false;
    }
  };

  return {
  document: initialDocument,
  past: [],
  future: [],
  selectedEntityIds: [],
  activeTool: 'select',
  lastError: null,
  setTool: (activeTool) => set({ activeTool }),
  select: (selectedEntityIds) => set({ selectedEntityIds }),
  commit: (label, recipe) => {
    const before = get().document;
    const draft = produce(before, recipe);
    const candidate = CadDocumentSchema.safeParse({
      ...draft,
      revision: before.revision + 1,
    });
    if (!candidate.success) {
      set({ lastError: `${label} : ${validationMessage(candidate.error)}` });
      return false;
    }
    const next = synchronizeLayerCounts(candidate.data);
    set((state) => ({
      document: next,
      past: [...state.past, before].slice(-100),
      future: [],
      lastError: null,
    }));
    return true;
  },
  addEntity: (entity) => {
    const state = get();
    const layer = state.document.layers.find((item) => item.id === entity.layerId);
    if (!layer) {
      set({ lastError: 'Calque introuvable pour cette entité' });
      return false;
    }
    if (layer.locked) {
      set({ lastError: `Calque ${layer.code} verrouillé` });
      return false;
    }
    const ok = get().commit('Ajout d’entité', (document) => {
      document.entities.push(entity);
    });
    if (ok) set({ selectedEntityIds: [entity.id] });
    return ok;
  },
  updateEntity: (id, patch) => {
    const state = get();
    const entity = state.document.entities.find((item) => item.id === id);
    if (!entity) {
      set({ lastError: 'Entité introuvable' });
      return false;
    }
    const sourceLayer = state.document.layers.find((item) => item.id === entity.layerId);
    if (sourceLayer?.locked) {
      set({ lastError: `Calque ${sourceLayer.code} verrouillé` });
      return false;
    }
    const candidate = { ...entity, ...patch, id: entity.id, kind: entity.kind } as Entity;
    const targetLayer = state.document.layers.find((item) => item.id === candidate.layerId);
    if (!targetLayer) {
      set({ lastError: 'Calque de destination introuvable' });
      return false;
    }
    if (targetLayer.locked) {
      set({ lastError: `Calque ${targetLayer.code} verrouillé` });
      return false;
    }
    const parsed = EntitySchema.safeParse(candidate);
    if (!parsed.success) {
      set({ lastError: `Modification refusée : ${validationMessage(parsed.error)}` });
      return false;
    }
    return get().commit('Modification d’entité', (document) => {
      document.entities = document.entities.map((item) => item.id === id ? parsed.data : item);
    });
  },
  deleteSelected: () => {
    const state = get();
    const ids = new Set(state.selectedEntityIds);
    if (ids.size === 0) {
      set({ lastError: 'Sélectionnez au moins une entité à effacer' });
      return false;
    }
    const selected = state.document.entities.filter((entity) => ids.has(entity.id));
    const locked = selected.find((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked);
    if (locked) {
      const layer = state.document.layers.find((item) => item.id === locked.layerId);
      set({ lastError: `Calque ${layer?.code ?? 'inconnu'} verrouillé` });
      return false;
    }
    const ok = get().commit('Effacement', (document) => {
      document.entities = document.entities.filter((entity) => !ids.has(entity.id));
    });
    if (ok) set({ selectedEntityIds: [] });
    return ok;
  },
  moveSelected: (dx, dy) => {
    const state = get();
    const ids = new Set(state.selectedEntityIds);
    if (ids.size === 0 || (dx === 0 && dy === 0)) return false;
    const selected = state.document.entities.filter((entity) => ids.has(entity.id));
    const locked = selected.find((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked);
    if (locked) {
      const layer = state.document.layers.find((item) => item.id === locked.layerId);
      set({ lastError: `Calque ${layer?.code ?? 'inconnu'} verrouillé` });
      return false;
    }
    return get().commit('Déplacement', (document) => {
      document.entities = document.entities.map((entity) =>
        ids.has(entity.id) ? translateEntity(entity, { x: dx, y: dy }) : entity,
      );
    });
  },
  copySelected: (dx, dy) => {
    const state = get();
    const ids = new Set(state.selectedEntityIds);
    if (ids.size === 0 || (dx === 0 && dy === 0)) return false;
    const selected = state.document.entities.filter((entity) => ids.has(entity.id));
    const locked = selected.find((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked);
    if (locked) {
      set({ lastError: 'Un calque de la sélection est verrouillé' });
      return false;
    }
    const clones = selected.map((entity) => {
      const layer = state.document.layers.find((item) => item.id === entity.layerId);
      return layer ? translateClone(entity, layer, { x: dx, y: dy }) : null;
    });
    if (clones.some((entity) => entity === null)) return false;
    const validClones = clones.filter((entity): entity is Entity => entity !== null);
    const newIds = validClones.map((entity) => entity.id);
    const ok = get().commit('Copie', (document) => {
      document.entities.push(...validClones);
    });
    if (ok) set({ selectedEntityIds: newIds });
    return ok;
  },
  rotateSelected: (angle, center) => {
    const state = get();
    const ids = new Set(state.selectedEntityIds);
    const selected = state.document.entities.filter((entity) => ids.has(entity.id));
    if (selected.length === 0) return false;
    if (selected.some((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked)) {
      set({ lastError: 'Un calque de la sélection est verrouillé' });
      return false;
    }
    const pivot = center ?? entitiesCenter(selected);
    return get().commit('Rotation', (document) => {
      document.entities = document.entities.map((entity) => ids.has(entity.id) ? rotateEntity(entity, angle, pivot) : entity);
    });
  },
  scaleSelected: (factor, center) => {
    const state = get();
    const ids = new Set(state.selectedEntityIds);
    const selected = state.document.entities.filter((entity) => ids.has(entity.id));
    if (selected.length === 0) return false;
    if (!Number.isFinite(factor) || factor <= 0) {
      set({ lastError: 'Le facteur d’échelle doit être strictement positif' });
      return false;
    }
    if (selected.some((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked)) {
      set({ lastError: 'Un calque de la sélection est verrouillé' });
      return false;
    }
    const pivot = center ?? entitiesCenter(selected);
    return get().commit('Mise à l’échelle', (document) => {
      document.entities = document.entities.map((entity) => ids.has(entity.id) ? scaleEntity(entity, factor, pivot) : entity);
    });
  },
  mirrorSelected: (axis) => {
    const state = get();
    const ids = new Set(state.selectedEntityIds);
    const selected = state.document.entities.filter((entity) => ids.has(entity.id));
    if (selected.length === 0) return false;
    if (selected.some((entity) => state.document.layers.find((layer) => layer.id === entity.layerId)?.locked)) {
      set({ lastError: 'Un calque de la sélection est verrouillé' });
      return false;
    }
    const pivot = entitiesCenter(selected);
    return get().commit('Miroir', (document) => {
      document.entities = document.entities.map((entity) => ids.has(entity.id) ? mirrorEntity(entity, axis, pivot) : entity);
    });
  },
  offsetSelected: (distance) => applyOperation('Offset', (selected) => offsetEntities(selected, distance)),
  trimSelected: (keep) => applyOperation('Trim', (selected) => trimEntities(selected, keep)),
  extendSelected: () => applyOperation('Extend', extendEntities),
  filletSelected: (radius) => applyOperation('Fillet', (selected) => filletEntities(selected, radius)),
  chamferSelected: (distance) => applyOperation('Chamfer', (selected) => chamferEntities(selected, distance)),
  createBlockFromSelection: (name) => {
    const state = get();
    const ids = [...state.selectedEntityIds];
    const cleanName = name.trim();
    if (ids.length === 0) {
      set({ lastError: 'Sélectionnez les entités à convertir en bloc' });
      return false;
    }
    if (state.document.blocks.some((block) => block.name.toLowerCase() === cleanName.toLowerCase())) {
      set({ lastError: `Le bloc ${cleanName} existe déjà` });
      return false;
    }
    const selected = state.document.entities.filter((entity) => ids.includes(entity.id));
    const layer = state.document.layers.find((item) => item.id === state.document.activeLayerId);
    return get().commit('Création de bloc', (document) => {
      document.blocks.push({
        id: createId('blk'),
        name: cleanName,
        basePoint: entitiesCenter(selected),
        entityIds: ids,
        referenceCount: 0,
        previewColor: layer?.color ?? '#8B93A1',
      });
    });
  },
  insertBlock: (blockId, position) => {
    const state = get();
    const block = state.document.blocks.find((item) => item.id === blockId);
    if (!block) return false;
    const sourceEntities = block.entityIds.map((id) => state.document.entities.find((entity) => entity.id === id)).filter((entity): entity is Entity => Boolean(entity));
    if (sourceEntities.length !== block.entityIds.length) {
      set({ lastError: 'Les entités du bloc sont introuvables' });
      return false;
    }
    const target = position ?? block.basePoint;
    const delta = { x: target.x - block.basePoint.x, y: target.y - block.basePoint.y };
    const clones = sourceEntities.map((entity) => {
      const layer = state.document.layers.find((item) => item.id === entity.layerId);
      return layer && !layer.locked ? translateClone(entity, layer, delta) : null;
    });
    if (clones.some((entity) => entity === null)) {
      set({ lastError: 'Un calque source est verrouillé ou introuvable' });
      return false;
    }
    const validClones = clones.filter((entity): entity is Entity => entity !== null);
    const newIds = validClones.map((entity) => entity.id);
    const ok = get().commit('Insertion de bloc', (document) => {
      document.entities.push(...validClones);
      const insertedBlock = document.blocks.find((item) => item.id === blockId);
      if (insertedBlock) insertedBlock.referenceCount += 1;
    });
    if (ok) set({ selectedEntityIds: newIds });
    return ok;
  },
  importAssembly: (source, offset = { x: 0, y: 0 }) => {
    const state = get();
    const parsed = CadDocumentSchema.safeParse(source);
    if (!parsed.success) {
      set({ lastError: validationMessage(parsed.error) });
      return false;
    }
    const layerById = new Map(state.document.layers.map((layer) => [layer.id, layer]));
    const sourceLayerById = new Map(parsed.data.layers.map((layer) => [layer.id, layer]));
    const entityIdMap = new Map<string, string>();
    const clones = parsed.data.entities.map((entity) => {
      const sourceLayer = sourceLayerById.get(entity.layerId);
      const targetLayer = sourceLayer ? state.document.layers.find((layer) => layer.code === sourceLayer.code) : undefined;
      const layer = targetLayer ?? layerById.get(state.document.activeLayerId);
      if (!layer || layer.locked) return null;
      const clone = translateClone(entity, layer, offset);
      entityIdMap.set(entity.id, clone.id);
      return clone;
    });
    if (clones.some((entity) => entity === null)) {
      set({ lastError: 'Un calque de l’assemblage est verrouillé ou introuvable' });
      return false;
    }
    const validClones = clones.filter((entity): entity is Entity => entity !== null);
    const newIds = validClones.map((entity) => entity.id);
    const ok = get().commit('Import d’assemblage', (document) => {
      document.entities.push(...validClones);
      for (const block of parsed.data.blocks) {
        const internalIds = block.entityIds.map((id) => entityIdMap.get(id)).filter((id): id is string => Boolean(id));
        if (internalIds.length === 0) continue;
        document.blocks.push({
          ...block,
          id: createId('blk'),
          basePoint: { x: block.basePoint.x + offset.x, y: block.basePoint.y + offset.y },
          entityIds: internalIds,
          referenceCount: 0,
        });
      }
    });
    if (ok) set({ selectedEntityIds: newIds });
    return ok;
  },
  updateEngineeringMaterial: (patch) => {
    const current = get().document.engineeringBlueprint?.cad3d?.material;
    if (!current) {
      set({ lastError: 'Aucun matériau CAD 3D n’est associé au document' });
      return false;
    }
    return get().commit('Modification du matériau', (document) => {
      const material = document.engineeringBlueprint?.cad3d?.material;
      if (material) Object.assign(material, patch);
    });
  },
  addLayer: (input) => {
    const document = get().document;
    if (document.layers.some((layer) => layer.code === input.code)) {
      set({ lastError: `Le code calque ${input.code} existe déjà` });
      return false;
    }
    const parsed = LayerSchema.safeParse({ ...input, id: createId('lay'), entityCount: 0 });
    if (!parsed.success) {
      set({ lastError: validationMessage(parsed.error) });
      return false;
    }
    return get().commit('Création de calque', (draft) => {
      draft.layers.push(parsed.data);
      draft.activeLayerId = parsed.data.id;
    });
  },
  patchLayer: (id, patch) => {
    const parsed = LayerPatchSchema.safeParse(patch);
    if (!parsed.success) {
      set({ lastError: validationMessage(parsed.error) });
      return false;
    }
    return get().commit('Modification de calque', (document) => {
      const layer = document.layers.find((item) => item.id === id);
      if (layer) Object.assign(layer, parsed.data);
    });
  },
  setActiveLayer: (id) => {
    const document = get().document;
    if (!document.layers.some((layer) => layer.id === id)) return;
    // Préférence d’interface : pas une opération géométrique dans Undo/Redo.
    set({ document: { ...document, activeLayerId: id } });
  },
  replaceDocument: (document) => {
    const parsed = CadDocumentSchema.safeParse(document);
    if (!parsed.success) {
      set({ lastError: validationMessage(parsed.error) });
      return false;
    }
    set({
      document: synchronizeLayerCounts(parsed.data),
      past: [],
      future: [],
      selectedEntityIds: [],
      lastError: null,
    });
    return true;
  },
  undo: () => {
    const state = get();
    const previous = state.past[state.past.length - 1];
    if (!previous) return;
    set({
      document: previous,
      past: state.past.slice(0, -1),
      future: [state.document, ...state.future].slice(0, 100),
      selectedEntityIds: [],
      lastError: null,
    });
  },
  redo: () => {
    const state = get();
    const next = state.future[0];
    if (!next) return;
    set({
      document: next,
      past: [...state.past, state.document].slice(-100),
      future: state.future.slice(1),
      selectedEntityIds: [],
      lastError: null,
    });
  },
  clearError: () => set({ lastError: null }),
  };
});
