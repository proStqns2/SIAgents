import { useUiStore, type DrawerMode } from '../store/ui-store';
import { SiteIcon, type SiteIconName } from './SiteIcon';

const ITEMS: Array<{ id: DrawerMode; label: string; icon: SiteIconName; available: boolean }> = [
  { id: 'properties', label: 'Properties', icon: 'settings', available: true },
  { id: 'layers', label: 'Calques', icon: 'cad-2d', available: true },
  { id: 'blocks', label: 'Blocs / Parts', icon: 'cad-3d', available: false },
  { id: 'xrefs', label: 'XREF / Assemblages', icon: 'assembly', available: false },
  { id: 'annotations', label: 'Traces / Annotations', icon: 'diagnostics', available: false },
  { id: 'script', label: 'Script / Console', icon: 'workflow', available: false },
  { id: 'agents', label: 'Agents IA', icon: 'agents', available: false },
];

export function IconRail() {
  const drawerMode = useUiStore((state) => state.drawerMode);
  const setDrawerMode = useUiStore((state) => state.setDrawerMode);
  return (
    <nav className="icon-rail" aria-label="Panneaux du laboratoire">
      <div className="rail-brand" title="NEXUS CAD LAB">N</div>
      <div className="rail-items">
        {ITEMS.map((item) => {
          return (
            <button
              key={item.id}
              type="button"
              className={`rail-button ${drawerMode === item.id ? 'active' : ''}`}
              onClick={() => setDrawerMode(item.id)}
              title={item.available ? item.label : `${item.label} — Bientôt`}
              aria-label={item.available ? item.label : `${item.label} — Bientôt`}
            >
              <SiteIcon name={item.icon} size={21} />
              {!item.available && <span className="rail-soon">Bientôt</span>}
            </button>
          );
        })}
      </div>
      <div className="rail-bottom" title="Canvas 2D déterministe">2D</div>
    </nav>
  );
}
