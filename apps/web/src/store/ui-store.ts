import { create } from 'zustand';
import type { BlueprintDomain } from '@nexus-cad/unified-kernel';
import type { OsnapMode } from '../engine/snap';

export type DrawerMode =
  | 'properties'
  | 'layers'
  | 'blocks'
  | 'xrefs'
  | 'annotations'
  | 'script'
  | 'agents';

export const THEME_NAMES = ['dark', 'blueprint', 'studio', 'cathedral'] as const;
export type ThemeName = typeof THEME_NAMES[number];
export function isThemeName(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEME_NAMES as readonly string[]).includes(value);
}
export type ViewportMode = '2d' | '3d';
export type StatusToggle = 'osnap' | 'otrack' | 'ortho' | 'polar' | 'grid' | 'snap';

function initialTheme(): ThemeName {
  if (typeof document !== 'undefined') {
    const fromDocument = document.documentElement.dataset.theme;
    if (isThemeName(fromDocument)) return fromDocument;
  }
  try {
    const stored = window.localStorage.getItem('nexus-cad.theme.v1');
    if (isThemeName(stored)) return stored;
  } catch {
    // Le thème reste sombre si le stockage du navigateur est indisponible.
  }
  return 'dark';
}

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
  engineeringNavigation: { domain: BlueprintDomain; nonce: number } | null;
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
  requestEngineering: (domain: BlueprintDomain) => void;
  clearEngineeringNavigation: () => void;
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
  theme: initialTheme(),
  viewportMode: '2d',
  status: { osnap: true, otrack: false, ortho: false, polar: false, grid: true, snap: false },
  activeOsnaps: DEFAULT_OSNAPS,
  parallelReferenceId: null,
  cursor: { x: 0, y: 0 },
  zoomRequest: 0,
  renderRequest: 0,
  engineeringNavigation: null,
  setDrawerMode: (drawerMode) => set({ drawerMode, drawerOpen: true }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setDrawerWidth: (drawerWidth) => set({ drawerWidth: Math.max(240, Math.min(280, drawerWidth)) }),
  setTheme: (theme) => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
      document.documentElement.classList.remove(...THEME_NAMES.map((name) => `theme-${name}`));
      document.documentElement.classList.add(`theme-${theme}`);
    }
    try {
      window.localStorage.setItem('nexus-cad.theme.v1', theme);
    } catch {
      // La préférence reste active pour cette session si le stockage est bloqué.
    }
    set({ theme });
  },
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
  requestEngineering: (domain) => set((state) => ({
    engineeringNavigation: { domain, nonce: (state.engineeringNavigation?.nonce ?? 0) + 1 },
  })),
  clearEngineeringNavigation: () => set({ engineeringNavigation: null }),
}));
