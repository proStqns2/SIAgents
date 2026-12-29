import { lazy, Suspense, useEffect } from 'react';
import { CommandConsole } from './components/CommandConsole';
import { ContextDrawer } from './components/ContextDrawer';
import { IconRail } from './components/IconRail';
import { StatusBar } from './components/StatusBar';
import { TopBar } from './components/TopBar';
import { useUiStore } from './store/ui-store';
import { COMMAND_REGISTRY } from './lib/command-registry';
import { executeCommand } from './lib/command-handler';

const Viewport = lazy(() =>
  import('./components/Viewport').then((module) => ({ default: module.Viewport })),
);
const CommandPalette = lazy(() =>
  import('@nexus-cad/ui/command-palette').then((module) => ({ default: module.CommandPalette })),
);

export function App() {
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  const setDrawerMode = useUiStore((state) => state.setDrawerMode);
  const commandPaletteOpen = useUiStore((state) => state.commandPaletteOpen);
  const setCommandPaletteOpen = useUiStore((state) => state.setCommandPaletteOpen);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen(!useUiStore.getState().commandPaletteOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen]);
  const commandItems = [
    ...COMMAND_REGISTRY.filter((command) => command.available).map((command) => ({
      id: command.name,
      label: command.name,
      description: command.summary,
      onSelect: () => executeCommand(command.name),
    })),
    {
      id: 'theme-toggle',
      label: 'Basculer le thème',
      description: theme === 'dark' ? 'Activer Blueprint' : 'Activer le thème sombre',
      onSelect: () => setTheme(theme === 'dark' ? 'blueprint' : 'dark'),
    },
    {
      id: 'open-layers',
      label: 'Ouvrir les calques',
      description: 'Gestionnaire de calques du document',
      onSelect: () => setDrawerMode('layers'),
    },
  ];
  return (
    <div className={`app-shell theme-${theme}`} data-theme={theme}>
      <TopBar />
      <div className="workspace-shell">
        <IconRail />
        <ContextDrawer />
        <section className="center-column" aria-label="Espace de travail CAO">
          <Suspense fallback={<div className="viewport-loading">Chargement du viewport…</div>}>
            <Viewport />
          </Suspense>
          <CommandConsole />
          <StatusBar />
        </section>
      </div>
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={commandPaletteOpen}
            onOpenChange={setCommandPaletteOpen}
            items={commandItems}
          />
        </Suspense>
      )}
    </div>
  );
}
