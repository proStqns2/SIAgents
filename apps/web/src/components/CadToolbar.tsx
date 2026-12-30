import { useDocumentStore, type ToolName } from '../store/document-store';
import { useUiStore, type StatusToggle } from '../store/ui-store';

const TOOLS: Array<{ id: ToolName; label: string; shortcut: string }> = [
  { id: 'select', label: 'Sélection', shortcut: 'V' },
  { id: 'line', label: 'Ligne', shortcut: 'L' },
  { id: 'polyline', label: 'Polyligne', shortcut: 'PL' },
  { id: 'rect', label: 'Rectangle', shortcut: 'R' },
  { id: 'circle', label: 'Cercle', shortcut: 'C' },
  { id: 'arc', label: 'Arc', shortcut: 'A' },
  { id: 'point', label: 'Point', shortcut: 'PT' },
  { id: 'text', label: 'Texte', shortcut: 'T' },
  { id: 'move', label: 'Déplacer', shortcut: 'M' },
  { id: 'pan', label: 'Pan', shortcut: 'P' },
  { id: 'zoom', label: 'Zoom', shortcut: 'Z' },
];

const VIEW_TOGGLES: Array<{ id: StatusToggle; label: string }> = [
  { id: 'grid', label: 'Grille' },
  { id: 'ortho', label: 'Ortho' },
  { id: 'snap', label: 'Snap' },
  { id: 'osnap', label: 'OSNAP' },
  { id: 'polar', label: 'Polar' },
];

/** Commandes visibles du CAD 2D : chaque action modifie l’état réel du document. */
export function CadToolbar() {
  const activeTool = useDocumentStore((state) => state.activeTool);
  const setTool = useDocumentStore((state) => state.setTool);
  const selectedCount = useDocumentStore((state) => state.selectedEntityIds.length);
  const canUndo = useDocumentStore((state) => state.past.length > 0);
  const canRedo = useDocumentStore((state) => state.future.length > 0);
  const undo = useDocumentStore((state) => state.undo);
  const redo = useDocumentStore((state) => state.redo);
  const deleteSelected = useDocumentStore((state) => state.deleteSelected);
  const status = useUiStore((state) => state.status);
  const toggleStatus = useUiStore((state) => state.toggleStatus);
  const requestZoomExtents = useUiStore((state) => state.requestZoomExtents);

  return (
    <div className="cad-toolbar" aria-label="Barre d’outils CAO 2D">
      <div className="cad-toolbar-group" role="group" aria-label="Outils de dessin et navigation">
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className={`cad-tool-button ${activeTool === tool.id ? 'active' : ''}`}
            onClick={() => setTool(tool.id)}
            aria-pressed={activeTool === tool.id}
            title={`${tool.label} (${tool.shortcut})`}
          >
            {tool.label}
          </button>
        ))}
      </div>
      <div className="cad-toolbar-group" role="group" aria-label="Transactions et sélection">
        <button type="button" className="cad-tool-button" onClick={() => undo()} disabled={!canUndo}>Annuler</button>
        <button type="button" className="cad-tool-button" onClick={() => redo()} disabled={!canRedo}>Rétablir</button>
        <button type="button" className="cad-tool-button danger" onClick={() => deleteSelected()} disabled={selectedCount === 0}>Effacer</button>
        <button type="button" className="cad-tool-button" onClick={requestZoomExtents}>Fit</button>
      </div>
      <div className="cad-toolbar-group" role="group" aria-label="Aides de dessin">
        {VIEW_TOGGLES.map((toggle) => (
          <button
            key={toggle.id}
            type="button"
            className={`cad-tool-button ${status[toggle.id] ? 'active' : ''}`}
            onClick={() => toggleStatus(toggle.id)}
            aria-pressed={status[toggle.id]}
          >
            {toggle.label}
          </button>
        ))}
      </div>
    </div>
  );
}
