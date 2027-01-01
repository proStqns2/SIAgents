import { flushSync } from 'react-dom';
import { applyAtomicThemeChange } from '@nexus-cad/motion';
import { THEME_NAMES, useUiStore, type ThemeName } from '../store/ui-store';

export const THEME_STORAGE_KEY = 'nexus-cad.theme.v1';
export const THEME_LABELS: Record<ThemeName, string> = {
  dark: 'Obsidian',
  blueprint: 'Blueprint',
  studio: 'Studio',
  cathedral: 'Cathédrale',
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

export function nextTheme(current: ThemeName): ThemeName {
  const index = THEME_NAMES.indexOf(current);
  return THEME_NAMES[(index + 1) % THEME_NAMES.length] ?? 'dark';
}

export function isLightTheme(theme: ThemeName): boolean {
  return theme === 'blueprint' || theme === 'cathedral';
}

export function themeToggleLabel(current: ThemeName): string {
  return `Activer ${THEME_LABELS[nextTheme(current)]}`;
}

export function toggleTheme(): void {
  const current = useUiStore.getState().theme;
  const next = nextTheme(current);
  const apply = () => flushSync(() => useUiStore.getState().setTheme(next));
  const documentWithTransitions = document as ViewTransitionDocument;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!reduced && typeof documentWithTransitions.startViewTransition === 'function') {
    documentWithTransitions.startViewTransition(apply);
    return;
  }
  void applyAtomicThemeChange(apply);
}
