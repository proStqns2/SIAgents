import { create } from 'zustand';
import { EngineeringBlueprintSchema, type EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../../store/document-store';

interface EngineeringState {
  active: EngineeringBlueprint | null;
  past: Array<EngineeringBlueprint | null>;
  future: Array<EngineeringBlueprint | null>;
  lastError: string | null;
  accept: (blueprint: EngineeringBlueprint) => boolean;
  undo: () => void;
  redo: () => void;
  clearError: () => void;
}

/**
 * Façade de l’Atelier : le document canonical est la seule source des
 * instantanés. Ainsi HITL, les révisions 2D/3D et la persistance locale
 * partagent exactement le même historique, sans second modèle divergence.
 */
function mirrorDocument(): void {
  const state = useDocumentStore.getState();
  useEngineeringStore.setState({
    active: state.document.engineeringBlueprint ?? null,
    past: state.past.map((document) => document.engineeringBlueprint ?? null),
    future: state.future.map((document) => document.engineeringBlueprint ?? null),
    lastError: state.lastError,
  });
}

export const useEngineeringStore = create<EngineeringState>((set) => ({
  active: null,
  past: [],
  future: [],
  lastError: null,
  accept: (blueprint) => {
    const parsed = EngineeringBlueprintSchema.safeParse(blueprint);
    if (!parsed.success) {
      set({ lastError: `Blueprint refusé : ${parsed.error.issues[0]?.message ?? 'schéma invalide'}` });
      return false;
    }
    const accepted = useDocumentStore.getState().commit('Acceptation HITL du blueprint ingénierie', (document) => {
      document.engineeringBlueprint = parsed.data;
    });
    if (!accepted) {
      set({ lastError: useDocumentStore.getState().lastError });
      return false;
    }
    mirrorDocument();
    return true;
  },
  undo: () => {
    useDocumentStore.getState().undo();
    mirrorDocument();
  },
  redo: () => {
    useDocumentStore.getState().redo();
    mirrorDocument();
  },
  clearError: () => {
    useDocumentStore.getState().clearError();
    set({ lastError: null });
  },
}));

useDocumentStore.subscribe((state, previous) => {
  if (state.document !== previous.document || state.lastError !== previous.lastError) mirrorDocument();
});
mirrorDocument();
