import { produce } from 'immer';
import { create } from 'zustand';
import {
  CadDocumentSchema,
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
} from '@nexus-cad/unified-kernel';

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
  deleteSelected: () => boolean;
  moveSelected: (dx: number, dy: number) => boolean;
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
export const useDocumentStore = create<DocumentState>((set, get) => ({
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
  deleteSelected: () => {
    const ids = new Set(get().selectedEntityIds);
    if (ids.size === 0) {
      set({ lastError: 'Sélectionnez au moins une entité à effacer' });
      return false;
    }
    const ok = get().commit('Effacement', (document) => {
      document.entities = document.entities.filter((entity) => !ids.has(entity.id));
    });
    if (ok) set({ selectedEntityIds: [] });
    return ok;
  },
  moveSelected: (dx, dy) => {
    const ids = new Set(get().selectedEntityIds);
    if (ids.size === 0 || (dx === 0 && dy === 0)) return false;
    return get().commit('Déplacement', (document) => {
      document.entities = document.entities.map((entity) =>
        ids.has(entity.id) ? translateEntity(entity, { x: dx, y: dy }) : entity,
      );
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
}));
