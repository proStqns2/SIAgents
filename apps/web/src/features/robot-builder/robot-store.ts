import { produce } from 'immer';
import { create } from 'zustand';
import {
  createEmptyProject,
  validateRobotProject,
  type GravityPreset,
  type PrimitiveShapeId,
  type RobotComponent,
  type RobotProject,
  type RobotPart,
  type RobotTab,
  type TerrainPreset,
  type TransformTool,
  type Vec3,
} from './robot-types';

const HISTORY_LIMIT = 80;

interface RobotStore {
  project: RobotProject;
  past: RobotProject[];
  future: RobotProject[];
  activeTab: RobotTab;
  selectedPartId: string | null;
  selectedComponentId: string | null;
  selectedPin: { componentId: string; pinId: string } | null;
  booleanSelection: string[];
  transformTool: TransformTool;
  snap: boolean;
  rotationSnap: boolean;
  guides: boolean;
  grid: boolean;
  axes: boolean;
  projection: 'perspective' | 'ortho';
  viewRequest: { view: 'front' | 'right' | 'top'; sequence: number } | null;
  frameRequest: number;
  commit: (recipe: (draft: RobotProject) => void) => void;
  replaceProject: (project: RobotProject, record?: boolean) => void;
  undo: () => void;
  redo: () => void;
  clearAll: () => void;
  setActiveTab: (tab: RobotTab) => void;
  selectPart: (id: string | null) => void;
  selectComponent: (id: string | null) => void;
  setSelectedPin: (pin: { componentId: string; pinId: string } | null) => void;
  setBooleanSelection: (ids: string[]) => void;
  setTransformTool: (tool: TransformTool) => void;
  setViewOption: (option: 'snap' | 'rotationSnap' | 'guides' | 'grid' | 'axes', value: boolean) => void;
  setProjection: (projection: 'perspective' | 'ortho') => void;
  requestView: (view: 'front' | 'right' | 'top') => void;
  requestFrame: () => void;
  updatePart: (id: string, patch: Partial<RobotPart>) => void;
  updateComponent: (id: string, patch: Partial<RobotComponent>) => void;
  setGravity: (gravity: GravityPreset) => void;
  setTerrain: (terrain: TerrainPreset) => void;
  setSimulationSpeed: (speed: number) => void;
  setShowColliders: (show: boolean) => void;
  setShowRaycasts: (show: boolean) => void;
}

export const useRobotStore = create<RobotStore>((set, get) => ({
  project: createEmptyProject(),
  past: [],
  future: [],
  activeTab: 'design',
  selectedPartId: null,
  selectedComponentId: null,
  selectedPin: null,
  booleanSelection: [],
  transformTool: 'move',
  snap: true,
  rotationSnap: true,
  guides: true,
  grid: true,
  axes: true,
  projection: 'perspective',
  viewRequest: null,
  frameRequest: 0,
  commit: (recipe) => {
    const current = get().project;
    const next = produce(current, recipe);
    set((state) => ({
      project: next,
      past: [...state.past, current].slice(-HISTORY_LIMIT),
      future: [],
    }));
  },
  replaceProject: (project, record = true) => {
    const current = get().project;
    set((state) => ({
      project,
      past: record ? [...state.past, current].slice(-HISTORY_LIMIT) : state.past,
      future: record ? [] : state.future,
      selectedPartId: project.parts.some((part) => part.id === state.selectedPartId) ? state.selectedPartId : null,
      selectedComponentId: project.components.some((component) => component.id === state.selectedComponentId) ? state.selectedComponentId : null,
      booleanSelection: [],
    }));
  },
  undo: () => {
    const { past, future, project } = get();
    const previous = past.at(-1);
    if (!previous) return;
    set({ project: previous, past: past.slice(0, -1), future: [project, ...future].slice(0, HISTORY_LIMIT), selectedPartId: null, booleanSelection: [] });
  },
  redo: () => {
    const { past, future, project } = get();
    const next = future[0];
    if (!next) return;
    set({ project: next, past: [...past, project].slice(-HISTORY_LIMIT), future: future.slice(1), selectedPartId: null, booleanSelection: [] });
  },
  clearAll: () => {
    const current = get().project;
    const next = { ...createEmptyProject(), name: current.name, library: current.library };
    get().replaceProject(next);
    set({ selectedPartId: null, selectedComponentId: null, selectedPin: null, booleanSelection: [] });
  },
  setActiveTab: (activeTab) => set({ activeTab }),
  selectPart: (selectedPartId) => set({ selectedPartId, booleanSelection: selectedPartId ? get().booleanSelection : [] }),
  selectComponent: (selectedComponentId) => set({ selectedComponentId }),
  setSelectedPin: (selectedPin) => set({ selectedPin }),
  setBooleanSelection: (booleanSelection) => set({ booleanSelection }),
  setTransformTool: (transformTool) => set({ transformTool }),
  setViewOption: (option, value) => set({ [option]: value }),
  setProjection: (projection) => set({ projection }),
  requestView: (view) => set((state) => ({ viewRequest: { view, sequence: (state.viewRequest?.sequence ?? 0) + 1 } })),
  requestFrame: () => set((state) => ({ frameRequest: state.frameRequest + 1 })),
  updatePart: (id, patch) => get().commit((draft) => {
    const part = draft.parts.find((item) => item.id === id);
    if (part) Object.assign(part, patch);
  }),
  updateComponent: (id, patch) => get().commit((draft) => {
    const component = draft.components.find((item) => item.id === id);
    if (component) Object.assign(component, patch);
  }),
  setGravity: (gravity) => get().commit((draft) => { draft.gravity = gravity; }),
  setTerrain: (terrain) => get().commit((draft) => { draft.terrain = terrain; }),
  setSimulationSpeed: (simulationSpeed) => get().commit((draft) => { draft.simulationSpeed = simulationSpeed; }),
  setShowColliders: (showColliders) => get().commit((draft) => { draft.showColliders = showColliders; }),
  setShowRaycasts: (showRaycasts) => get().commit((draft) => { draft.showRaycasts = showRaycasts; }),
}));

export function importRobotProject(text: string): RobotProject {
  return validateRobotProject(JSON.parse(text) as unknown);
}

export function projectToJson(project: RobotProject): string {
  return JSON.stringify(project, null, 2);
}

export function downloadText(content: string, filename: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type { PrimitiveShapeId, Vec3 };
