import type { MechGenerationResult } from '@nexus-cad/unified-kernel';
import { diffScad } from './diff';

interface MechProposalPanelProps {
  proposal: MechGenerationResult;
  currentCode: string;
  onAccept: () => void;
  onReject: () => void;
  onInspect: () => void;
}

export function MechProposalPanel({ proposal, currentCode, onAccept, onReject, onInspect }: MechProposalPanelProps) {
  const diff = diffScad(currentCode, proposal.scadCode);
  return (
    <section className="mech-proposal" aria-label="Proposition IA à valider">
      <div className="mech-proposal-heading"><div><span className="mech-eyebrow">HITL · NON APPLIQUÉE</span><h3>{proposal.title}</h3></div><span className="mech-status-badge">À valider</span></div>
      <p>{proposal.summaryFr}</p>
      <div className="mech-proposal-meta"><span>{proposal.providerUsed}</span><span>{proposal.modelUsed}</span>{proposal.materialDefault ? <span>{proposal.materialDefault}</span> : null}</div>
      {proposal.warnings.length ? <ul className="mech-warnings">{proposal.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul> : null}
      <div className="mech-diff" aria-label="Différence du code OpenSCAD">
        {diff.map((line, index) => <div className={`mech-diff-line mech-diff-${line.type}`} key={`${line.type}-${index}`}><span>{line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}</span><code>{line.text || ' '}</code></div>)}
      </div>
      <div className="mech-proposal-actions"><button type="button" className="mech-button mech-button-primary" onClick={onAccept}>Accepter</button><button type="button" className="mech-button" onClick={onReject}>Rejeter</button><button type="button" className="mech-button mech-button-quiet" onClick={onInspect}>Inspecter</button></div>
      <p className="mech-hitl-note">Le modèle actif et son maillage restent inchangés jusqu’à Accepter.</p>
    </section>
  );
}
