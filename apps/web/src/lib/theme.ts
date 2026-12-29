import { flushSync } from 'react-dom';
import { applyAtomicThemeChange } from '@nexus-cad/motion';
import { useUiStore, type ThemeName } from '../store/ui-store';

export const THEME_STORAGE_KEY = 'nexus-cad.theme.v1';

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

export function toggleTheme(): void {
  const current = useUiStore.getState().theme;
  const next: ThemeName = current === 'dark' ? 'blueprint' : 'dark';
  const apply = () => flushSync(() => useUiStore.getState().setTheme(next));
  const documentWithTransitions = document as ViewTransitionDocument;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!reduced && typeof documentWithTransitions.startViewTransition === 'function') {
    documentWithTransitions.startViewTransition(apply);
    return;
  }
  void applyAtomicThemeChange(apply);
}
