import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { Entity } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';
import { useUiStore, type DrawerMode } from '../store/ui-store';
import { createText } from '../lib/entity-factory';
import { downloadDocument, readDocumentFile } from '../lib/persistence';
import { executeCommand } from '../lib/command-handler';
import { EntityPropertyEditor } from './EntityPropertyEditor';
import { CadOperationsPanel } from './CadOperationsPanel';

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
    case 'arc':
      return `Centre (${entity.center.x.toFixed(2)}, ${entity.center.y.toFixed(2)}) · rayon ${entity.radius.toFixed(2)}`;
    case 'point':
      return `Position (${entity.position.x.toFixed(2)}, ${entity.position.y.toFixed(2)})`;
    case 'text':
      return `“${entity.content}” · hauteur ${entity.height.toFixed(2)}`;
  }
}

function numberValue(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function ContextDrawer() {
  const navigate = useNavigate();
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
  const copySelected = useDocumentStore((state) => state.copySelected);
  const rotateSelected = useDocumentStore((state) => state.rotateSelected);
  const scaleSelected = useDocumentStore((state) => state.scaleSelected);
  const mirrorSelected = useDocumentStore((state) => state.mirrorSelected);
  const createBlockFromSelection = useDocumentStore((state) => state.createBlockFromSelection);
  const insertBlock = useDocumentStore((state) => state.insertBlock);
  const importAssembly = useDocumentStore((state) => state.importAssembly);
  const updateEngineeringMaterial = useDocumentStore((state) => state.updateEngineeringMaterial);
  const addEntity = useDocumentStore((state) => state.addEntity);
  const select = useDocumentStore((state) => state.select);
  const lastError = useDocumentStore((state) => state.lastError);
  const [showLayerForm, setShowLayerForm] = useState(false);
  const [newLayer, setNewLayer] = useState({ code: '50', name: 'NOUVEAU', color: '#4EA1FF' });
  const [blockName, setBlockName] = useState('NOUVEAU_BLOC');
  const [angle, setAngle] = useState('15');
  const [factor, setFactor] = useState('2');
  const [offset, setOffset] = useState('10');
  const [annotation, setAnnotation] = useState({ content: 'NOTE', x: '0', y: '0', height: '2.5' });
  const [scriptInput, setScriptInput] = useState('');
  const [scriptOutput, setScriptOutput] = useState('');
  const [panelNotice, setPanelNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const assemblyInput = useRef<HTMLInputElement>(null);

  if (!drawerOpen) return null;

  const activeLayer = document.layers.find((layer) => layer.id === document.activeLayerId);
  const selected = document.entities.filter((entity) => selectedEntityIds.includes(entity.id));
  const textEntities = document.entities.filter((entity) => entity.kind === 'text');
  const material = document.engineeringBlueprint?.cad3d?.material;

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

  const createBlock = () => {
    if (createBlockFromSelection(blockName)) {
      setPanelNotice(`Bloc « ${blockName.trim()} » créé depuis la sélection.`);
    }
  };

  const addAnnotation = () => {
    if (!activeLayer) return;
    const content = annotation.content.trim();
    if (!content) {
      setPanelNotice('Saisissez le contenu de l’annotation.');
      return;
    }
    const entity = createText(
      activeLayer,
      { x: numberValue(annotation.x, 0), y: numberValue(annotation.y, 0) },
      content,
      numberValue(annotation.height, 2.5),
    );
    if (addEntity(entity)) {
      setPanelNotice(`Annotation « ${content} » ajoutée sur ${activeLayer.code}.`);
      setAnnotation((current) => ({ ...current, content: 'NOTE' }));
    }
  };

  const runScript = () => {
    const value = scriptInput.trim();
    if (!value) return;
    const outcome = executeCommand(value);
    setScriptOutput(`${value} → ${outcome.status} : ${outcome.message}`);
    setScriptInput('');
  };

  const exportAssembly = () => {
    const outcome = downloadDocument(document);
    setPanelNotice(outcome.message);
  };

  const importAssemblyFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setPanelNotice(null);
    const outcome = await readDocumentFile(file);
    if (!outcome.ok || !outcome.document) {
      setPanelNotice(outcome.message);
    } else if (importAssembly(outcome.document)) {
      setPanelNotice(`Assemblage « ${outcome.document.meta.name} » importé dans le document local.`);
    } else {
      setPanelNotice(useDocumentStore.getState().lastError ?? 'Import refusé.');
    }
    setImporting(false);
    if (assemblyInput.current) assemblyInput.current.value = '';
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
              <div className="empty-panel">Sélectionnez une entité dans le viewport pour inspecter et transformer sa géométrie.</div>
            ) : (
              <>
                {selected.length === 1 && <EntityPropertyEditor entity={selected[0]!} />}
                <div className="property-list">
                  {selected.map((entity) => (
                    <div className="property-card" key={entity.id}>
                      <span className="eyebrow">{entity.kind.toUpperCase()}</span>
                      <code>{entity.id}</code>
                      <p>{geometrySummary(entity)}</p>
                      <p>Calque : {document.layers.find((layer) => layer.id === entity.layerId)?.code ?? 'inconnu'}</p>
                    </div>
                  ))}
                </div>
                <div className="transform-controls" aria-label="Transformations de la sélection">
                  <label>Décalage<input type="number" step="1" value={offset} onChange={(event) => setOffset(event.target.value)} /></label>
                  <button type="button" className="small-button" onClick={() => copySelected(numberValue(offset, 10), 0)}>Copier +X</button>
                  <button type="button" className="small-button" onClick={() => copySelected(0, numberValue(offset, 10))}>Copier +Y</button>
                  <label>Angle (°)<input type="number" step="1" value={angle} onChange={(event) => setAngle(event.target.value)} /></label>
                  <button type="button" className="small-button" onClick={() => rotateSelected((numberValue(angle, 15) * Math.PI) / 180)}>Pivoter</button>
                  <label>Facteur<input type="number" min="0.01" step="0.1" value={factor} onChange={(event) => setFactor(event.target.value)} /></label>
                  <button type="button" className="small-button" onClick={() => scaleSelected(numberValue(factor, 2))}>Échelle</button>
                  <button type="button" className="small-button" onClick={() => mirrorSelected('x')}>Miroir X</button>
                  <button type="button" className="small-button" onClick={() => mirrorSelected('y')}>Miroir Y</button>
                  <button type="button" className="small-button danger-button" onClick={deleteSelected}>Effacer la sélection</button>
                </div>
                <CadOperationsPanel />
              </>
            )}
            <div className="material-section">
              <div className="section-title"><span>Matériau du blueprint CAD 3D</span></div>
              {material ? (
                <>
                  <label>Densité<input type="number" min="0" step="1" value={material.density} onChange={(event) => updateEngineeringMaterial({ density: Number(event.target.value) })} /></label>
                  <label>Module de Young<input type="number" min="0" step="1" value={material.youngModulus ?? 0} onChange={(event) => updateEngineeringMaterial({ youngModulus: Number(event.target.value) })} /></label>
                  <label>Couleur<input type="color" value={material.albedo} onChange={(event) => updateEngineeringMaterial({ albedo: event.target.value })} /></label>
                  <label>Métallicité<input type="number" min="0" max="1" step="0.05" value={material.metalness} onChange={(event) => updateEngineeringMaterial({ metalness: Number(event.target.value) })} /></label>
                  <label>Rugosité<input type="number" min="0" max="1" step="0.05" value={material.roughness} onChange={(event) => updateEngineeringMaterial({ roughness: Number(event.target.value) })} /></label>
                </>
              ) : (
                <>
                  <p className="muted">Acceptez un blueprint CAD 3D dans l’Atelier pour activer ses propriétés physiques.</p>
                  <button type="button" className="small-button" onClick={() => void navigate({ to: '/studio/engineering', search: { domain: 'cad3d' } })}>Ouvrir l’Atelier 3D</button>
                </>
              )}
            </div>
          </div>
        )}
        {mode === 'blocks' && (
          <div className="blocks-panel">
            <p className="muted">Créez un bloc depuis la sélection, puis insérez une instance sans dupliquer le schéma.</p>
            <label>Nom du bloc<input value={blockName} maxLength={64} onChange={(event) => setBlockName(event.target.value)} /></label>
            <button type="button" className="small-button primary-action" onClick={createBlock} disabled={selected.length === 0}>Créer depuis la sélection ({selected.length})</button>
            <div className="block-list">
              {document.blocks.length === 0 ? <div className="empty-panel">Aucun bloc dans ce document.</div> : document.blocks.map((block) => (
                <div className="block-row" key={block.id}>
                  <span><strong>{block.name}</strong><small>{block.entityIds.length} entité(s) · {block.referenceCount} insertion(s)</small></span>
                  <button type="button" className="small-button" onClick={() => insertBlock(block.id, { x: block.basePoint.x + numberValue(offset, 10), y: block.basePoint.y })}>Insérer</button>
                </div>
              ))}
            </div>
          </div>
        )}
        {mode === 'xrefs' && (
          <div className="xrefs-panel">
            <p className="muted">Importez un document JSON local : les entités et blocs sont remappés, puis ajoutés comme transaction annulable.</p>
            <input ref={assemblyInput} type="file" accept="application/json,.json" aria-label="Importer un assemblage JSON" onChange={(event) => void importAssemblyFile(event.target.files?.[0])} disabled={importing} />
            <button type="button" className="small-button" onClick={exportAssembly}>Exporter le document JSON</button>
            <div className="empty-panel">{document.entities.length} entité(s) · {document.blocks.length} bloc(s) · révision {document.revision}</div>
          </div>
        )}
        {mode === 'annotations' && (
          <div className="annotations-panel">
            <p className="muted">Ajoutez du texte paramétrique au calque actif et sélectionnez-le dans le viewport.</p>
            <label>Contenu<input value={annotation.content} maxLength={512} onChange={(event) => setAnnotation({ ...annotation, content: event.target.value })} /></label>
            <div className="annotation-coordinates">
              <label>X<input type="number" value={annotation.x} onChange={(event) => setAnnotation({ ...annotation, x: event.target.value })} /></label>
              <label>Y<input type="number" value={annotation.y} onChange={(event) => setAnnotation({ ...annotation, y: event.target.value })} /></label>
              <label>Hauteur<input type="number" min="0.01" step="0.1" value={annotation.height} onChange={(event) => setAnnotation({ ...annotation, height: event.target.value })} /></label>
            </div>
            <button type="button" className="small-button primary-action" onClick={addAnnotation}>Ajouter l’annotation</button>
            <div className="annotation-list">
              {textEntities.length === 0 ? <div className="empty-panel">Aucune annotation texte.</div> : textEntities.map((entity) => (
                <button type="button" key={entity.id} className="small-button" onClick={() => select([entity.id])}>“{entity.content}”</button>
              ))}
            </div>
          </div>
        )}
        {mode === 'script' && (
          <div className="script-panel">
            <p className="muted">Exécutez la même console deterministe que le bas de page, avec validation des transactions.</p>
            <label>Commande<input value={scriptInput} onChange={(event) => setScriptInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') runScript(); }} placeholder="L 0,0 10,0" /></label>
            <button type="button" className="small-button primary-action" onClick={runScript}>Exécuter</button>
            <div className="script-output" role="log" aria-live="polite">{scriptOutput || 'Aucune commande exécutée depuis ce panneau.'}</div>
          </div>
        )}
        {mode === 'agents' && (
          <div className="agents-panel">
            <p className="muted">L’agent propose un blueprint ; vous inspectez le diff et acceptez manuellement avant toute modification.</p>
            <button type="button" className="small-button primary-action" onClick={() => void navigate({ to: '/studio/engineering', search: { domain: 'cad3d' } })}>Ouvrir l’Atelier IA</button>
            <div className="empty-panel">Aucun agent automatisé n’est lancé sans votre action.</div>
          </div>
        )}
        {(panelNotice || lastError) && <div className={`drawer-error ${panelNotice && !lastError ? 'notice' : ''}`} role={lastError ? 'alert' : 'status'}>{lastError ?? panelNotice}</div>}
      </div>
    </aside>
  );
}
