import { useState } from 'react';
import { useDocumentStore } from '../store/document-store';
import { executeCommand } from '../lib/command-handler';

/** Commandes de modification visibles, avec leurs paramètres et leur résultat. */
export function CadOperationsPanel() {
  const selectedCount = useDocumentStore((state) => state.selectedEntityIds.length);
  const [distance, setDistance] = useState('1');
  const [keep, setKeep] = useState('');
  const [radius, setRadius] = useState('2');
  const [chamfer, setChamfer] = useState('1');
  const [notice, setNotice] = useState<string | null>(null);

  const run = (command: string) => {
    const outcome = executeCommand(command);
    setNotice(`${outcome.status} : ${outcome.message}`);
  };

  return (
    <section className="cad-operations" aria-label="Opérations géométriques">
      <div className="section-title"><span>Opérations géométriques</span><span className="count-pill">{selectedCount}</span></div>
      <p className="muted">Sélectionnez la géométrie cible, puis la référence lorsque deux lignes sont demandées.</p>
      <div className="cad-operation-row">
        <label>Offset distance<input value={distance} aria-label="Offset distance" onChange={(event) => setDistance(event.target.value)} /></label>
        <button type="button" className="small-button" disabled={selectedCount === 0} onClick={() => run(`OFFSET ${distance}`)}>Offset</button>
      </div>
      <div className="cad-operation-row">
        <label>Trim keep (x,y)<input value={keep} placeholder="optionnel" aria-label="Trim keep" onChange={(event) => setKeep(event.target.value)} /></label>
        <button type="button" className="small-button" disabled={selectedCount !== 2} onClick={() => run(`TRIM ${keep.replace(/\s+/g, '')}`.trim())}>Trim</button>
        <button type="button" className="small-button" disabled={selectedCount !== 2} onClick={() => run('EXTEND')}>Extend</button>
      </div>
      <div className="cad-operation-row">
        <label>Fillet radius<input type="number" min="0.001" step="0.1" value={radius} aria-label="Fillet radius" onChange={(event) => setRadius(event.target.value)} /></label>
        <button type="button" className="small-button" disabled={selectedCount !== 2} onClick={() => run(`FILLET ${radius}`)}>Fillet</button>
      </div>
      <div className="cad-operation-row">
        <label>Chamfer distance<input type="number" min="0.001" step="0.1" value={chamfer} aria-label="Chamfer distance" onChange={(event) => setChamfer(event.target.value)} /></label>
        <button type="button" className="small-button" disabled={selectedCount !== 2} onClick={() => run(`CHAMFER ${chamfer}`)}>Chamfer</button>
      </div>
      {notice && <p className="cad-operation-notice" role="status">{notice}</p>}
    </section>
  );
}
