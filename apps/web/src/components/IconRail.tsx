import {
  Box,
  Braces,
  Command,
  Layers,
  Settings2,
  Share2,
  Sparkles,
  type LucideIcon,
} from '@nexus-cad/icons';
import { useUiStore, type DrawerMode } from '../store/ui-store';

const ITEMS: Array<{ id: DrawerMode; label: string; icon: LucideIcon; available: boolean }> = [
  { id: 'properties', label: 'Properties', icon: Settings2, available: true },
  { id: 'layers', label: 'Calques', icon: Layers, available: true },
  { id: 'blocks', label: 'Blocs / Parts', icon: Box, available: false },
  { id: 'xrefs', label: 'XREF / Assemblages', icon: Share2, available: false },
  { id: 'annotations', label: 'Traces / Annotations', icon: Braces, available: false },
  { id: 'script', label: 'Script / Console', icon: Command, available: false },
  { id: 'agents', label: 'Agents IA', icon: Sparkles, available: false },
];

export function IconRail() {
  const drawerMode = useUiStore((state) => state.drawerMode);
  const setDrawerMode = useUiStore((state) => state.setDrawerMode);
  return (
    <nav className="icon-rail" aria-label="Panneaux du laboratoire">
      <div className="rail-brand" title="NEXUS CAD LAB">N</div>
      <div className="rail-items">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`rail-button ${drawerMode === item.id ? 'active' : ''}`}
              onClick={() => setDrawerMode(item.id)}
              title={item.available ? item.label : `${item.label} — Bientôt`}
              aria-label={item.available ? item.label : `${item.label} — Bientôt`}
            >
              <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
              {!item.available && <span className="rail-soon">Bientôt</span>}
            </button>
          );
        })}
      </div>
      <div className="rail-bottom" title="Canvas 2D déterministe">2D</div>
    </nav>
  );
}
