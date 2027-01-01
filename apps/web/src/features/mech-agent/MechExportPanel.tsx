interface MechExportPanelProps {
  onStl: () => void;
  onScad: () => void;
  onDxf: () => void;
  exporting: boolean;
  hasModel: boolean;
}

export function MechExportPanel({ onStl, onScad, onDxf, exporting, hasModel }: MechExportPanelProps) {
  return (
    <div className="mech-export-panel">
      <span className="mech-eyebrow">EXPORTS LOCAUX</span>
      <h3>Fichiers de fabrication</h3>
      <p>Les exports sont compilés par OpenSCAD WASM dans votre navigateur. Aucune clé API n’est utilisée pour ces fichiers.</p>
      <button type="button" className="mech-button mech-button-primary" onClick={onStl} disabled={!hasModel || exporting}>STL binaire · qualité fine</button>
      <button type="button" className="mech-button" onClick={onScad} disabled={!hasModel || exporting}>SCAD · valeurs courantes + commentaires</button>
      <button type="button" className="mech-button" onClick={onDxf} disabled={!hasModel || exporting}>DXF · projection 2D</button>
      {exporting ? <p className="mech-export-status" role="status">Compilation d’export en cours…</p> : null}
    </div>
  );
}
