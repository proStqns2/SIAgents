import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Entity } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';
import { useUiStore, type DrawerMode } from '../store/ui-store';
import { PendingPanel } from './PendingPanel';

const TITLES: Record<DrawerMode, string> = {
  properties: 'Properties',
  layers: 'Calques',
  blocks: 'Blocs / Parts Library',
  xrefs: 'XREF / Assemblages',
  annotations: 'Traces / Annotations',
  script: 'Script / Console',
  agents: 'Agents IA',
};

function geometrySummary(entity: Entity): string {
  switch (entity.kind) {
    case 'line':
      return `Début (${entity.start.x.toFixed(2)}, ${entity.start.y.toFixed(2)}) → fin (${entity.end.x.toFixed(2)}, ${entity.end.y.toFixed(2)})`;
    case 'polyline':
      return `${entity.points.length} sommets · ${entity.closed ? 'fermée' : 'ouverte'}`;
    case 'circle':
      return `Centre (${entity.center.x.toFixed(2)}, ${entity.center.y.toFixed(2)}) · rayon ${entity.radius.toFixed(2)}`;
    case 'arc':
      return `Centre (${entity.center.x.toFixed(2)}, ${entity.center.y.toFixed(2)}) · rayon ${entity.radius.toFixed(2)}`;
    case 'point':
      return `Position (${entity.position.x.toFixed(2)}, ${entity.position.y.toFixed(2)})`;
    case 'text':
      return `“${entity.content}” · hauteur ${entity.height.toFixed(2)}`;
  }
}

export function ContextDrawer() {
  const mode = useUiStore((state) => state.drawerMode);
  const drawerOpen = useUiStore((state) => state.drawerOpen);
  const drawerWidth = useUiStore((state) => state.drawerWidth);
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen);
  const setDrawerWidth = useUiStore((state) => state.setDrawerWidth);
  const document = useDocumentStore((state) => state.document);
  const selectedEntityIds = useDocumentStore((state) => state.selectedEntityIds);
  const patchLayer = useDocumentStore((state) => state.patchLayer);
  const addLayer = useDocumentStore((state) => state.addLayer);
  const setActiveLayer = useDocumentStore((state) => state.setActiveLayer);
  const deleteSelected = useDocumentStore((state) => state.deleteSelected);
  const lastError = useDocumentStore((state) => state.lastError);
  const [showLayerForm, setShowLayerForm] = useState(false);
  const [newLayer, setNewLayer] = useState({ code: '50', name: 'NOUVEAU', color: '#4EA1FF' });

  if (!drawerOpen) return null;

  const activeLayer = document.layers.find((layer) => layer.id === document.activeLayerId);
  const selected = document.entities.filter((entity) => selectedEntityIds.includes(entity.id));

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = drawerWidth;
    const move = (moveEvent: PointerEvent) => setDrawerWidth(startWidth + moveEvent.clientX - startX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const submitLayer = () => {
    const ok = addLayer({
      code: newLayer.code.toUpperCase(),
      name: newLayer.name.toUpperCase().replace(/[^A-Z0-9_\- ]/g, ''),
      color: newLayer.color,
      visible: true,
      locked: false,
      lineWeight: 0.18,
    });
    if (ok) setShowLayerForm(false);
  };

  return (
    <aside className="context-drawer" style={{ width: drawerWidth }} aria-label={TITLES[mode]}>
      <div className="drawer-header">
        <div><span className="eyebrow">CONTEXTE</span><h2>{TITLES[mode]}</h2></div>
        <button type="button" className="subtle-button" onClick={() => setDrawerOpen(false)} aria-label="Fermer le panneau">×</button>
      </div>
      <div className="drawer-resize-handle" onPointerDown={startResize} aria-label="Redimensionner le panneau" />
      <div className="drawer-content">
        {mode === 'layers' && (
          <>
            <div className="panel-toolbar">
              <span>{document.layers.length} calques · {document.units}</span>
              <button type="button" className="small-button" onClick={() => setShowLayerForm((value) => !value)}>+ Créer</button>
            </div>
            {showLayerForm && (
              <div className="layer-form">
                <label>Code<input value={newLayer.code} maxLength={6} onChange={(event) => setNewLayer({ ...newLayer, code: event.target.value })} /></label>
                <label>Nom<input value={newLayer.name} maxLength={48} onChange={(event) => setNewLayer({ ...newLayer, name: event.target.value })} /></label>
                <label>Couleur<input type="color" value={newLayer.color} onChange={(event) => setNewLayer({ ...newLayer, color: event.target.value })} /></label>
                <button type="button" className="small-button primary-action" onClick={submitLayer}>Valider</button>
              </div>
            )}
            <div className="layer-list">
              {document.layers.map((layer) => (
                <div key={layer.id} className={`layer-row ${layer.id === document.activeLayerId ? 'active-layer' : ''}`}>
                  <button type="button" className="layer-main" onClick={() => setActiveLayer(layer.id)} title="Définir comme calque actif">
                    <span className="layer-code">{layer.code}</span>
                    <span className="layer-name">{layer.name}<small>{layer.entityCount} entité(s)</small></span>
                  </button>
                  <input type="color" value={layer.color} aria-label={`Couleur ${layer.name}`} onChange={(event) => patchLayer(layer.id, { color: event.target.value })} />
                  <button type="button" className="layer-icon" onClick={() => patchLayer(layer.id, { visible: !layer.visible })} title={layer.visible ? 'Masquer' : 'Afficher'}>{layer.visible ? '◉' : '○'}</button>
                  <button type="button" className="layer-icon" onClick={() => patchLayer(layer.id, { locked: !layer.locked })} title={layer.locked ? 'Déverrouiller' : 'Verrouiller'}>{layer.locked ? '🔒' : '○'}</button>
                </div>
              ))}
            </div>
            {activeLayer && (
              <div className="active-layer-properties">
                <span className="eyebrow">CALQUE ACTIF</span>
                <strong>{activeLayer.code} · {activeLayer.name}</strong>
                <label>Épaisseur <input type="number" min="0.05" max="2" step="0.05" value={activeLayer.lineWeight} onChange={(event) => { const value = Number(event.target.value); if (value >= 0.05 && value <= 2) patchLayer(activeLayer.id, { lineWeight: value }); }} /></label>
              </div>
            )}
          </>
        )}
        {mode === 'properties' && (
          <div className="properties-panel">
            <div className="panel-toolbar"><span>Sélection</span><span className="count-pill">{selected.length}</span></div>
            {selected.length === 0 ? (
              <div className="empty-panel">Sélectionnez une entité dans le viewport pour inspecter sa géométrie.</div>
            ) : (
              <div className="property-list">
                {selected.map((entity) => (
                  <div className="property-card" key={entity.id}>
                    <span className="eyebrow">{entity.kind.toUpperCase()}</span>
                    <code>{entity.id}</code>
                    <p>{geometrySummary(entity)}</p>
                    <p>Calque : {document.layers.find((layer) => layer.id === entity.layerId)?.code ?? 'inconnu'}</p>
                  </div>
                ))}
                <button type="button" className="small-button danger-button" onClick={deleteSelected}>Effacer la sélection</button>
              </div>
            )}
            <div className="material-section">
              <div className="section-title"><span>Matériaux physiques</span><span className="soon-badge">Bientôt</span></div>
              {['Densité', 'Module de Young', 'Conductivité', 'Épaisseur', 'Tolérances'].map((label) => (
                <label key={label}>{label}<input disabled placeholder="Bientôt" /></label>
              ))}
            </div>
          </div>
        )}
        {mode === 'blocks' && <PendingPanel title="Blocs / Parts Library" description="Création de blocs, sous-assemblages, vignettes vectorielles/3D et compteurs d’instances." phase="la Phase 3" />}
        {mode === 'xrefs' && <PendingPanel title="XREF / Assemblages" description="Références externes et assemblages collaboratifs ne sont pas encore connectés." phase="la Phase 3" />}
        {mode === 'annotations' && <PendingPanel title="Traces / Annotations" description="Bibliothèques de traces et annotations normalisées arrivent dans une phase ultérieure." phase="la Phase 2" />}
        {mode === 'script' && <PendingPanel title="Script / Console" description="Monaco et les scripts Python/JS/LISP seront chargés paresseusement dans une phase ultérieure." phase="la Phase 6" />}
        {mode === 'agents' && <PendingPanel title="Agents IA" description="Le routage IA, l’IR Zod et l’orchestrateur neuro-symbolique ne sont pas encore connectés." phase="les Phases 4 à 6" />}
        {lastError && <div className="drawer-error" role="alert">{lastError}</div>}
      </div>
    </aside>
  );
}
