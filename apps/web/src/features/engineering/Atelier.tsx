import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import {
  BlueprintDomainSchema,
  EngineeringBlueprintSchema,
  type BlueprintDomain,
  type EngineeringBlueprint,
} from '@nexus-cad/unified-kernel';
import { useEngineeringStore } from './engineering-store';
import { useDocumentStore } from '../../store/document-store';
import { requestEngineeringBlueprint } from './api';
import { diffBlueprints, type BlueprintDiffEntry } from './blueprint-diff';
import { readEngineeringImage, type EngineeringImage } from './image';
import { EngineeringView } from './EngineeringView';
import { CadViewport } from './CadViewport';
import { EngineeringAnalysis } from './EngineeringAnalysis';
import { PlatformShell } from '../../components/PlatformShell';
import './engineering.css';

interface ConsoleMessage { level: 'info' | 'error' | 'success'; text: string }
type InspectorTab = 'summary' | 'json' | 'diff';

export function Atelier() {
  const { active, accept, undo, redo, lastError, clearError } = useEngineeringStore();
  const documentRevision = useDocumentStore((state) => state.document.revision);
  const search = useSearch({ from: '/studio/engineering' });
  const [prompt, setPrompt] = useState('');
  const [importJson, setImportJson] = useState('');
  const [domain, setDomain] = useState<BlueprintDomain>(() => {
    const parsed = BlueprintDomainSchema.safeParse(search.domain);
    return parsed.success ? parsed.data : 'cad3d';
  });
  const [image, setImage] = useState<EngineeringImage | null>(null);
  const [pending, setPending] = useState(false);
  const [proposal, setProposal] = useState<EngineeringBlueprint | null>(null);
  const [proposalJson, setProposalJson] = useState('');
  const [changes, setChanges] = useState<BlueprintDiffEntry[]>([]);
  const [messages, setMessages] = useState<ConsoleMessage[]>([]);
  const [tab, setTab] = useState<InspectorTab>('summary');

  useEffect(() => {
    const parsed = BlueprintDomainSchema.safeParse(search.domain);
    if (parsed.success) setDomain(parsed.data);
  }, [search.domain]);

  const log = (text: string, level: ConsoleMessage['level'] = 'info') =>
    setMessages((current) => [...current, { level, text }]);

  function imageChanged(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) { setImage(null); return; }
    readEngineeringImage(file).then((value) => {
      setImage(value);
      log(`Image jointe : ${file.name}`);
    }).catch((error: unknown) => log(error instanceof Error ? error.message : 'Image invalide.', 'error'));
  }

  async function generate() {
    clearError();
    if (!prompt.trim()) { log('Décrivez le problème avant de générer un blueprint.', 'error'); return; }
    setPending(true);
    try {
      const result = await requestEngineeringBlueprint({
        prompt: prompt.trim(),
        domain,
        ...(image ? { imageBase64: image.imageBase64, imageMimeType: image.imageMimeType } : {}),
      });
      setProposal(result.blueprint);
      setProposalJson(JSON.stringify(result.blueprint, null, 2));
      setChanges(diffBlueprints(active, result.blueprint));
      setTab('diff');
      log('Blueprint validé par Zod. Aucune modification active avant votre décision.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Échec AI inconnu.';
      log(message, 'error');
    } finally { setPending(false); }
  }

  function importBlueprint() {
    clearError();
    try {
      const value = JSON.parse(importJson) as unknown;
      const parsed = EngineeringBlueprintSchema.safeParse(value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        log(`Import refusé${issue ? ` (${issue.path.join('.') || 'racine'})` : ''} : ${issue?.message ?? 'schéma invalide'}.`, 'error');
        return;
      }
      setProposal(parsed.data);
      setProposalJson(JSON.stringify(parsed.data, null, 2));
      setChanges(diffBlueprints(active, parsed.data));
      setTab('diff');
      log('Blueprint JSON validé par Zod. Aucune modification active avant acceptation.');
    } catch (error) {
      log(`JSON invalide : ${error instanceof Error ? error.message : 'erreur de lecture'}.`, 'error');
    }
  }

  function acceptProposal() {
    if (!proposal) return;
    if (accept(proposal)) {
      log('Diff accepté : nouveau blueprint actif.', 'success');
      setProposal(null);
      setProposalJson('');
      setTab('summary');
    }
  }

  function rejectProposal() {
    setProposal(null);
    setProposalJson('');
    log('Proposition rejetée. Le modèle actif est inchangé.');
  }

  return <PlatformShell active="engineering" className="atelier-shell"><div className="atelier-page">
    <header className="atelier-header">
      <div><p className="eyebrow">IA serveur · JSCAD / Three.js · HITL obligatoire</p><h1>Atelier 3D générationnel</h1></div>
      <Link to="/studio/cad-2d" className="button button-secondary">Retour au CAD 2D</Link>
    </header>
    <div className="atelier-grid">
      <aside className="panel">
        <h2>Brief et pièce jointe</h2>
        <p className="muted">Le modèle propose du JSON. Vous inspectez chaque changement avant son application.</p>
        <label htmlFor="engineering-domain">Domaine</label>
        <select id="engineering-domain" value={domain} onChange={(event) => {
          const parsed = BlueprintDomainSchema.safeParse(event.target.value);
          if (parsed.success) setDomain(parsed.data);
        }}>{BlueprintDomainSchema.options.map((option) => <option key={option} value={option}>{option}</option>)}</select>
        <label htmlFor="engineering-prompt">Problème à résoudre</label>
        <textarea id="engineering-prompt" rows={8} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ex. Créez un support aluminium de 80 × 40 × 20 mm avec quatre trous de fixation et un chanfrein…" />
        <button className="button button-primary engineering-generate" onClick={generate} disabled={pending}>{pending ? 'Le serveur prépare le blueprint…' : 'Générer la 3D avec IA'}</button>
        {pending && <p className="muted" role="status">Le prompt est envoyé au fournisseur IA configuré côté serveur. Le blueprint est validé par Zod avant toute modification active ; le rendu JSCAD/Three.js reste local.</p>}
        {lastError && <p role="alert" className="inline-error">{lastError}</p>}
        <label htmlFor="engineering-image">Image de référence (facultatif)</label>
        <input id="engineering-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={imageChanged} />
        <label htmlFor="engineering-import">Blueprint JSON (import manuel, facultatif)</label>
        <textarea id="engineering-import" rows={5} value={importJson} onChange={(event) => setImportJson(event.target.value)} placeholder="Collez ici un blueprint JSON valide…" />
        <button className="button button-secondary" onClick={importBlueprint} disabled={!importJson.trim()}>Importer le JSON</button>
        <div className="unavailable"><h3>Limites de validation</h3><p>Le worker JSCAD/Three.js et les solveurs DC/AC, transitoire, QR et SVD sont implémentés. La conformité ISO 3952 complète, les boucles cinématiques et les composants nonlinear restent à valider ou à développer.</p></div>
      </aside>
      <main className="panel workspace-panel">
        <div className="panel-heading"><div><p className="eyebrow">Workspace vierge</p><h2>{active ? active.title : 'Aucune conception active'}</h2><span className="muted" data-testid="document-revision">Document lié · révision {documentRevision}</span></div><span className={`status-badge ${active ? 'status-success' : ''}`}>{active ? 'Actif' : 'Vide'}</span></div>
        {active ? <>
          <div className="toolbar"><button className="button button-secondary" onClick={undo}>Annuler</button><button className="button button-secondary" onClick={redo}>Rétablir</button></div>
          <div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'summary'} onClick={() => setTab('summary')}>Aperçu</button><button role="tab" aria-selected={tab === 'json'} onClick={() => setTab('json')}>JSON actif</button><button role="tab" aria-selected={tab === 'diff'} onClick={() => setTab('diff')}>Dernier diff</button></div>
          {tab === 'summary' && <>{active.cad3d && <CadViewport blueprint={active.cad3d} onError={(message) => log(message, 'error')} />}<EngineeringView blueprint={active} /><EngineeringAnalysis blueprint={active} onError={(message) => log(message, 'error')} /></>}
          {tab === 'json' && <pre className="json-view">{JSON.stringify(active, null, 2)}</pre>}
          {tab === 'diff' && <DiffTable entries={changes} />}
        </> : <div className="blank-workspace"><span className="blank-icon">◇</span><h3>Votre espace est vide</h3><p>Aucun objet de démonstration n’est chargé. Décrivez votre besoin et acceptez un blueprint pour commencer.</p></div>}
        {proposal && <section className="hitl-panel" aria-label="Validation humaine obligatoire">
          <div className="panel-heading"><div><p className="eyebrow">Étape obligatoire</p><h2>Diff proposé</h2></div><span className="status-badge">En attente</span></div>
          <h3>{proposal.title}</h3>
          <p className="muted">{proposal.assumptions.length} hypothèse(s) déclarée(s).</p>
          <div className="tabs"><button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>Résumé</button><button className={tab === 'json' ? 'active' : ''} onClick={() => setTab('json')}>JSON proposé</button><button className={tab === 'diff' ? 'active' : ''} onClick={() => setTab('diff')}>Diff {changes.length}</button></div>
          {tab === 'summary' && <>
            {proposal.cad3d && <><p className="muted">Aperçu 3D de la proposition — l’atelier actif n’a pas encore été modifié.</p><CadViewport blueprint={proposal.cad3d} onError={(message) => log(message, 'error')} /></>}
            <EngineeringView blueprint={proposal} />
          </>}
          {tab === 'json' && <pre className="json-view">{proposalJson}</pre>}
          {tab === 'diff' && <DiffTable entries={changes} />}
          <div className="toolbar"><button className="button button-primary" onClick={acceptProposal}>Accepter</button><button className="button button-secondary" onClick={rejectProposal}>Rejeter</button><button className="button button-secondary" onClick={() => setTab('json')}>Inspecter JSON</button></div>
        </section>}
      </main>
      <aside className="panel"><h2>Console atelier</h2><div className="console" role="log" aria-live="polite">{messages.length === 0 ? <p className="muted">Aucune opération IA.</p> : messages.map((message, index) => <p key={index} className={message.level}>{message.text}</p>)}</div></aside>
    </div>
  </div></PlatformShell>;
}

function DiffTable({ entries }: { entries: BlueprintDiffEntry[] }) {
  if (!entries.length) return <p className="muted">Aucun changement : le blueprint proposé est identique à l’actif.</p>;
  return <div className="table-scroll"><table><thead><tr><th>Chemin</th><th>Type</th><th>Avant</th><th>Après</th></tr></thead><tbody>{entries.map((entry, index) => <tr key={`${entry.path}-${index}`}><td><code>{entry.path}</code></td><td>{entry.kind}</td><td><pre>{JSON.stringify(entry.before, null, 2)}</pre></td><td><pre>{JSON.stringify(entry.after, null, 2)}</pre></td></tr>)}</tbody></table></div>;
}
