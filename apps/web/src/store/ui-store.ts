import { create } from 'zustand';
import type { OsnapMode } from '../engine/snap';

export type DrawerMode =
  | 'properties'
  | 'layers'
  | 'blocks'
  | 'xrefs'
  | 'annotations'
  | 'script'
  | 'agents';

export type ThemeName = 'dark' | 'blueprint';
export type ViewportMode = '2d' | '3d';
export type StatusToggle = 'osnap' | 'otrack' | 'ortho' | 'polar' | 'grid' | 'snap';

interface UiState {
  drawerMode: DrawerMode;
  drawerOpen: boolean;
  commandPaletteOpen: boolean;
  drawerWidth: number;
  theme: ThemeName;
  viewportMode: ViewportMode;
  status: Record<StatusToggle, boolean>;
  activeOsnaps: OsnapMode[];
  parallelReferenceId: string | null;
  cursor: { x: number; y: number };
  zoomRequest: number;
  renderRequest: number;
  setDrawerMode: (mode: DrawerMode) => void;
  setDrawerOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setDrawerWidth: (width: number) => void;
  setTheme: (theme: ThemeName) => void;
  setViewportMode: (mode: ViewportMode) => void;
  toggleStatus: (toggle: StatusToggle) => void;
  toggleOsnap: (mode: OsnapMode) => void;
  setParallelReference: (id: string | null) => void;
  setCursor: (cursor: { x: number; y: number }) => void;
  requestZoomExtents: () => void;
  requestRender: () => void;
}

const DEFAULT_OSNAPS: OsnapMode[] = [
  'endpoint',
  'midpoint',
  'intersection',
  'center',
  'quadrant',
  'perpendicular',
  'tangent',
  'nearest',
];

export const useUiStore = create<UiState>((set) => ({
  drawerMode: 'layers',
  drawerOpen: true,
  commandPaletteOpen: false,
  drawerWidth: 264,
  theme: 'dark',
  viewportMode: '2d',
  status: { osnap: true, otrack: false, ortho: false, polar: false, grid: true, snap: false },
  activeOsnaps: DEFAULT_OSNAPS,
  parallelReferenceId: null,
  cursor: { x: 0, y: 0 },
  zoomRequest: 0,
  renderRequest: 0,
  setDrawerMode: (drawerMode) => set({ drawerMode, drawerOpen: true }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setDrawerWidth: (drawerWidth) => set({ drawerWidth: Math.max(240, Math.min(280, drawerWidth)) }),
  setTheme: (theme) => set({ theme }),
  setViewportMode: (viewportMode) => set({ viewportMode }),
  toggleStatus: (toggle) =>
    set((state) => ({ status: { ...state.status, [toggle]: !state.status[toggle] } })),
  toggleOsnap: (mode) =>
    set((state) => ({
      activeOsnaps: state.activeOsnaps.includes(mode)
        ? state.activeOsnaps.filter((item) => item !== mode)
        : [...state.activeOsnaps, mode],
    })),
  setParallelReference: (parallelReferenceId) => set({ parallelReferenceId }),
  setCursor: (cursor) => set({ cursor }),
  requestZoomExtents: () => set((state) => ({ zoomRequest: state.zoomRequest + 1 })),
  requestRender: () => set((state) => ({ renderRequest: state.renderRequest + 1 })),
}));
