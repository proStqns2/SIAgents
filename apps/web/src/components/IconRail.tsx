import { useUiStore, type DrawerMode } from '../store/ui-store';
import { SiteIcon, type SiteIconName } from './SiteIcon';

const ITEMS: Array<{ id: DrawerMode; label: string; icon: SiteIconName }> = [
  { id: 'properties', label: 'Properties', icon: 'settings' },
  { id: 'layers', label: 'Calques', icon: 'cad-2d' },
  { id: 'blocks', label: 'Blocs / Parts', icon: 'cad-3d' },
  { id: 'xrefs', label: 'XREF / Assemblages', icon: 'assembly' },
  { id: 'annotations', label: 'Traces / Annotations', icon: 'diagnostics' },
  { id: 'script', label: 'Script / Console', icon: 'workflow' },
  { id: 'agents', label: 'Agents IA', icon: 'agents' },
];

export function IconRail() {
  const drawerMode = useUiStore((state) => state.drawerMode);
  const setDrawerMode = useUiStore((state) => state.setDrawerMode);
  return (
    <nav className="icon-rail" aria-label="Panneaux du laboratoire">
      <div className="rail-brand" title="SI AGENTS">SI</div>
      <div className="rail-items">
        {ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`rail-button ${drawerMode === item.id ? 'active' : ''}`}
            onClick={() => setDrawerMode(item.id)}
            title={item.label}
            aria-label={item.label}
            aria-pressed={drawerMode === item.id}
          >
            <SiteIcon name={item.icon} size={21} />
          </button>
        ))}
      </div>
      <div className="rail-bottom" title="Canvas 2D déterministe">2D</div>
    </nav>
  );
}
