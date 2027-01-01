import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button } from '@nexus-cad/ui/button';
import { Command, Moon, Sun } from '@nexus-cad/icons';
import { useUiStore } from '../store/ui-store';
import { isLightTheme, themeToggleLabel, toggleTheme } from '../lib/theme';
import { SyncStatusBadge } from './SyncStatus';
import { SiteIcon } from './SiteIcon';
import { AccountButton } from './AccountButton';

const CommandPalette = lazy(() =>
  import('@nexus-cad/ui/command-palette').then((module) => ({ default: module.CommandPalette })),
);

export type PlatformSection = 'hub' | 'cad2d' | 'engineering' | 'mech' | 'mechanics' | 'workflow' | 'engines' | 'robotics' | 'settings' | 'auth';

const NAVIGATION = [
  { to: '/hub', id: 'hub', label: 'Hub', icon: 'agents' },
  { to: '/studio/cad-2d', id: 'cad2d', label: 'CAD 2D', icon: 'cad-2d' },
  { to: '/studio/engineering', id: 'engineering', label: 'Atelier 3D', icon: 'cad-3d' },
  { to: '/mech-agent', id: 'mech', label: 'MechAgent', icon: 'cad-3d' },
  { to: '/studio/mechanics-lab', id: 'mechanics', label: 'Mécanique', icon: 'simulation' },
  { to: '/workflow', id: 'workflow', label: 'Workflow', icon: 'workflow' },
  { to: '/engines', id: 'engines', label: 'Engines', icon: 'simulation' },
  { to: '/robotics', id: 'robotics', label: 'Doom Solutions', icon: 'robot-logo' },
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
      id: 'theme-toggle',
      label: 'Basculer le thème',
      description: themeToggleLabel(theme),
      onSelect: toggleTheme,
    },
    {
      id: 'account-settings',
      label: 'Ouvrir les Paramètres',
      description: 'Compte, synchronisation et services',
      onSelect: () => { void navigate({ to: '/settings' }); },
    },
  ];

  return (
    <div className={`platform-shell theme-${theme} ${className}`.trim()} data-theme={theme}>
      <header className="platform-header">
        <Link to="/hub" className="platform-brand" aria-label="SI Agents · retour au Hub">
          <img className="platform-brand-logo" src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" fetchPriority="high" />
          <span><strong>SI AGENTS</strong><small>CINEMATICS INDUSTRIES</small></span>
        </Link>
        <nav className="platform-nav" aria-label="Navigation principale">
          {NAVIGATION.map((item) => (
            <Link key={item.id} to={item.to} className={active === item.id ? 'active' : undefined} aria-current={active === item.id ? 'page' : undefined}>
              <SiteIcon name={item.icon} size={16} /><span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="platform-actions">
          <SyncStatusBadge compact />
          <Link to="/settings" className="settings-entry-link" aria-label="Ouvrir les Paramètres"><SiteIcon name="settings" size={17} /><span>Paramètres</span></Link>
          <AccountButton compact />
          <Button variant="ghost" className="theme-button" onClick={toggleTheme} aria-label={themeToggleLabel(theme)} title={themeToggleLabel(theme)}>
            {isLightTheme(theme) ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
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
