import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button } from '@nexus-cad/ui/button';
import {
  Command,
  Moon,
  Sun,
} from '@nexus-cad/icons';
import { useUiStore } from '../store/ui-store';
import { toggleTheme } from '../lib/theme';
import { SyncStatusBadge } from './SyncStatus';
import { SiteIcon } from './SiteIcon';

const CommandPalette = lazy(() =>
  import('@nexus-cad/ui/command-palette').then((module) => ({ default: module.CommandPalette })),
);

export type PlatformSection = 'hub' | 'cad2d' | 'engineering' | 'workflow' | 'engines';

const NAVIGATION = [
  { to: '/', id: 'hub', label: 'Hub', icon: 'agents' },
  { to: '/studio/cad-2d', id: 'cad2d', label: 'CAD 2D', icon: 'cad-2d' },
  { to: '/studio/engineering', id: 'engineering', label: 'Atelier 3D', icon: 'cad-3d' },
  { to: '/workflow', id: 'workflow', label: 'Workflow', icon: 'workflow' },
  { to: '/engines', id: 'engines', label: 'Engines', icon: 'simulation' },
] as const;

export function PlatformShell({ children, active, className = '' }: {
  children: ReactNode;
  active: PlatformSection;
  className?: string;
}) {
  const theme = useUiStore((state) => state.theme);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const commands = [
    ...NAVIGATION.map((item) => ({
      id: `nav-${item.id}`,
      label: `Ouvrir ${item.label}`,
      description: 'Navigation de la plateforme',
      onSelect: () => { void navigate({ to: item.to }); },
    })),
    {
      id: 'nav-robotics',
      label: 'Ouvrir Robot Lab',
      description: 'Introduction et atelier robotique',
      onSelect: () => { void navigate({ to: '/robotics' }); },
    },
    {
      id: 'theme-toggle',
      label: 'Basculer le thème',
      description: theme === 'dark' ? 'Activer Blueprint clair' : 'Activer Obsidian sombre',
      onSelect: toggleTheme,
    },
  ];

  return (
    <div className={`platform-shell theme-${theme} ${className}`.trim()} data-theme={theme}>
      <header className="platform-header">
        <Link to="/" className="platform-brand" aria-label="NEXUS · retour au Hub">
          <img src="/assets/theme/logo-mark.svg" width="34" height="34" alt="" fetchPriority="high" />
          <span><strong>NEXUS</strong><small>OBSIDIAN ENGINE</small></span>
        </Link>
        <nav className="platform-nav" aria-label="Navigation principale">
          {NAVIGATION.map((item) => (
            <Link key={item.id} to={item.to} className={active === item.id ? 'active' : undefined} aria-current={active === item.id ? 'page' : undefined}>
              <SiteIcon name={item.icon} size={16} /><span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="platform-actions">
          <SyncStatusBadge />
          <Link to="/robotics" className="robotics-entry-link" aria-label="Ouvrir l’introduction Robot Lab"><SiteIcon name="robot-logo" size={23} /><span>Robot Lab</span></Link>
          <Button variant="ghost" className="theme-button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Activer le thème Blueprint' : 'Activer le thème Obsidian'} title={theme === 'dark' ? 'Blueprint clair' : 'Obsidian sombre'}>
            {theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </Button>
          <Button variant="rim" className="command-button" onClick={() => setPaletteOpen(true)} aria-label="Ouvrir la palette de commandes">
            <Command size={15} aria-hidden="true" /><span>Commandes</span><kbd>⌘K</kbd>
          </Button>
        </div>
      </header>
      <div className="platform-content">{children}</div>
      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} items={commands} />
        </Suspense>
      )}
    </div>
  );
}
