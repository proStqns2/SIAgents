import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import {
  AiProviderSchema,
  BlueprintDomainSchema,
  EngineeringBlueprintSchema,
  type ArenaHealth,
  type BlueprintDomain,
  type EngineeringBlueprint,
  type EngineeringChatMessage,
} from '@nexus-cad/unified-kernel';
import { useEngineeringStore } from './engineering-store';
import { useDocumentStore } from '../../store/document-store';
import { requestArenaHealth, requestEngineeringBlueprint } from './api';
import { usePreferredAiProvider } from '../../lib/ai-provider';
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
  const { provider, setProvider } = usePreferredAiProvider();
  const [prompt, setPrompt] = useState('');
  const [chatMessages, setChatMessages] = useState<EngineeringChatMessage[]>([]);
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
  const [arenaHealth, setArenaHealth] = useState<ArenaHealth | null>(null);
  const [healthPending, setHealthPending] = useState(false);
  const [tab, setTab] = useState<InspectorTab>('summary');
  const pageRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const parsed = BlueprintDomainSchema.safeParse(search.domain);
    if (parsed.success) setDomain(parsed.data);
  }, [search.domain]);

  const log = (text: string, level: ConsoleMessage['level'] = 'info') =>
    setMessages((current) => [...current, { level, text }]);

  async function checkArenaHealth() {
    setHealthPending(true);
    try {
      const health = await requestArenaHealth();
      setArenaHealth(health);
      log(health.reachable
        ? `Arena AI accessible${health.model ? ` avec ${health.model}` : ''}. La clé reste côté serveur.`
        : `Arena AI non disponible : ${health.error ?? 'configuration incomplète'}.`, health.reachable ? 'success' : 'error');
    } catch (error) {
      setArenaHealth(null);
      log(error instanceof Error ? error.message : 'Contrôle Arena impossible.', 'error');
    } finally {
      setHealthPending(false);
    }
  }

  function appendChat(message: EngineeringChatMessage): void {
    setChatMessages((current) => [...current, message].slice(-40));
  }

  function revealWorkspace(): void {
    // Le header mobile est plus haut que le contenu : replace le workspace dans
    // le scroll container plutôt que de le laisser sous la navigation.
    requestAnimationFrame(() => {
      const page = pageRef.current;
      const workspace = workspaceRef.current;
      if (!page || !workspace) return;
      const top = workspace.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
      page.scrollTo({ top: Math.max(0, top - 16), behavior: 'auto' });
    });
  }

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
    const content = prompt.trim();
    if (!content) { log('Décrivez le problème avant de générer un blueprint.', 'error'); return; }
    const userMessage: EngineeringChatMessage = { role: 'user', content };
    const nextChat = [...chatMessages, userMessage].slice(-40);
    setChatMessages(nextChat);
    setPending(true);
    const reference = proposal ?? active;
    try {
      const result = await requestEngineeringBlueprint({
        prompt: content,
        domain,
        provider,
        history: nextChat.slice(0, -1),
        ...(reference ? { previousJson: JSON.stringify(reference) } : {}),
        ...(image ? { imageBase64: image.imageBase64, imageMimeType: image.imageMimeType } : {}),
      });
      setProposal(result.blueprint);
      setProposalJson(JSON.stringify(result.blueprint, null, 2));
      setChanges(diffBlueprints(active, result.blueprint));
      setTab('diff');
      appendChat({
        role: 'assistant',
        content: `Proposition « ${result.blueprint.title} » validée par Zod, en attente de votre acceptation.`,
      });
      log(`Blueprint ${result.modelUsed} validé par Zod. Aucune modification active avant votre décision.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Échec AI inconnu.';
      appendChat({ role: 'assistant', content: `La génération a échoué : ${message}` });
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
      appendChat({ role: 'assistant', content: `Blueprint « ${proposal.title} » accepté et appliqué au document.` });
      setProposal(null);
      setProposalJson('');
      setTab('summary');
      revealWorkspace();
    }
  }

  function rejectProposal() {
    const title = proposal?.title ?? 'Proposition';
    setProposal(null);
    setProposalJson('');
    appendChat({ role: 'assistant', content: `« ${title} » rejetée. Le modèle actif est inchangé.` });
    log('Proposition rejetée. Le modèle actif est inchangé.');
    revealWorkspace();
  }

  return <PlatformShell active="engineering" className="atelier-shell"><div className="atelier-page" ref={pageRef}>
    <header className="atelier-header">
      <div><p className="eyebrow">IA serveur · JSCAD / Three.js · HITL obligatoire</p><h1>Atelier 3D générationnel</h1></div>
      <Link to="/studio/cad-2d" className="button button-secondary">Retour au CAD 2D</Link>
    </header>
    <div className="atelier-grid">
      <aside className="panel">
        <h2>Brief et pièce jointe</h2>
        <p className="muted">Le chat propose un blueprint géométrique JSCAD. Vous inspectez chaque changement avant son application.</p>
        <label htmlFor="engineering-provider">Fournisseur</label>
        <select id="engineering-provider" value={provider} onChange={(event) => {
          const parsed = AiProviderSchema.safeParse(event.target.value);
          if (parsed.success) setProvider(parsed.data);
        }}>
          <option value="arena">Arena AI · recommandé</option>
          <option value="huggingface">Hugging Face · Texte → 3D</option>
        </select>
        <div className="ai-provider-health">
          <button type="button" className="button button-secondary" onClick={() => void checkArenaHealth()} disabled={healthPending}>{healthPending ? 'Test Arena…' : 'Tester la connexion Arena'}</button>
          {arenaHealth && <small className={arenaHealth.reachable ? 'is-success' : 'is-error'}>{arenaHealth.reachable ? `Serveur accessible${arenaHealth.model ? ` · ${arenaHealth.model}` : ''}` : arenaHealth.error ?? 'Non configuré'}</small>}
        </div>
        <label htmlFor="engineering-domain">Domaine</label>
        <select id="engineering-domain" value={domain} onChange={(event) => {
          const parsed = BlueprintDomainSchema.safeParse(event.target.value);
          if (parsed.success) setDomain(parsed.data);
        }}>{BlueprintDomainSchema.options.map((option) => <option key={option} value={option}>{option}</option>)}</select>
        <div className="atelier-chat" data-testid="engineering-chat" role="log" aria-live="polite" aria-label="Discussion 3D">
          {chatMessages.length === 0
            ? <p className="muted">Décrivez la pièce ou la modification souhaitée. Le fil de discussion guidera le prochain blueprint.</p>
            : chatMessages.map((message, index) => <p key={index} className={`chat-${message.role}`}><strong>{message.role === 'user' ? 'Vous' : 'Atelier'}</strong> : {message.content}</p>)}
        </div>
        <div className="chat-actions"><button type="button" className="button button-secondary" onClick={() => setChatMessages([])} disabled={chatMessages.length === 0}>Effacer la discussion</button></div>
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
      <main className="panel workspace-panel" ref={workspaceRef}>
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
            {proposal.cad3d && <div className="hitl-preview-note" role="status"><strong>Revue avant exécution</strong><p>Le source JSCAD est inspectable dans l’onglet JSON. Aucun worker CAD n’est lancé pour cette proposition : acceptez-la pour l’exécuter, ou rejetez-la pour laisser le modèle actif inchangé.</p></div>}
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
