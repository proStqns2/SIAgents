import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import {
  AtelierProviderSchema,
  BlueprintDomainSchema,
  DOMAIN_LABELS,
  EngineeringBlueprintSchema,
  MakeDomainSchema,
  MakeRequestSchema,
  type ArenaHealth,
  type MakeDomain,
  type MakeGenerationResult,
  type MakeHealth,
  type MakeUnits,
  type EngineeringBlueprint,
  type EngineeringChatMessage,
  type EngineeringArtifactResult,
  type JobResult,
  type JobStatusResponse,
} from '@nexus-cad/unified-kernel';
import { useEngineeringStore } from './engineering-store';
import { useDocumentStore } from '../../store/document-store';
import { createGenerationJob, requestArenaHealth, requestEngineeringArtifacts, requestEngineeringBlueprint, requestMakeGeneration, requestMakeHealth, subscribeGenerationJob } from './api';
import { usePreferredAtelierProvider } from '../../lib/ai-provider';
import { diffBlueprints, type BlueprintDiffEntry } from './blueprint-diff';
import { readEngineeringImage, type EngineeringImage } from './image';
import { EngineeringView } from './EngineeringView';
import { CadViewport } from './CadViewport';
import { EngineeringAnalysis } from './EngineeringAnalysis';
import { PlatformShell } from '../../components/PlatformShell';
import './engineering.css';

interface ConsoleMessage { level: 'info' | 'error' | 'success'; text: string }
type InspectorTab = 'summary' | 'json' | 'diff';
type GenerationMode = 'ai' | 'job' | 'make';

const ArtifactDownloads = lazy(() => import('./ArtifactDownloads').then((module) => ({ default: module.ArtifactDownloads })));
const JobResultPanel = lazy(() => import('./JobResultPanel').then((module) => ({ default: module.JobResultPanel })));
const MakeResultPanel = lazy(() => import('./MakeResultPanel').then((module) => ({ default: module.MakeResultPanel })));
const MAKE_STEPS = ['ROUTING', 'CODEGEN', 'VALIDATE', 'DONE'] as const;

export function Atelier() {
  const { active, accept, undo: storeUndo, redo: storeRedo, lastError, clearError } = useEngineeringStore();
  const documentRevision = useDocumentStore((state) => state.document.revision);
  const search = useSearch({ from: '/studio/engineering' });
  const { provider: atelierProvider, setProvider: setAtelierProvider } = usePreferredAtelierProvider();
  const [prompt, setPrompt] = useState('');
  const [chatMessages, setChatMessages] = useState<EngineeringChatMessage[]>([]);
  const [importJson, setImportJson] = useState('');
  const [domain, setDomain] = useState<MakeDomain>(() => {
    const parsed = MakeDomainSchema.safeParse(search.domain);
    return parsed.success ? parsed.data : 'cad3d';
  });
  const [image, setImage] = useState<EngineeringImage | null>(null);
  const [makeUnits, setMakeUnits] = useState<MakeUnits>('mm');
  const [makeMaterial, setMakeMaterial] = useState('aluminium');
  const [makeConstraints, setMakeConstraints] = useState('');
  const [referenceImageUrl, setReferenceImageUrl] = useState('');
  const [makeResult, setMakeResult] = useState<MakeGenerationResult | null>(null);
  const [makeStage, setMakeStage] = useState<'idle' | 'routing' | 'codegen' | 'validate' | 'done' | 'error'>('idle');
  const [makeHealth, setMakeHealth] = useState<MakeHealth | null>(null);
  const [makeHealthPending, setMakeHealthPending] = useState(false);
  const [pending, setPending] = useState(false);
  const [generationMode, setGenerationMode] = useState<GenerationMode | null>(null);
  const [jobResult, setJobResult] = useState<JobResult | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatusResponse | null>(null);
  const jobStreamRef = useRef<(() => void) | null>(null);
  const [serverArtifacts, setServerArtifacts] = useState<EngineeringArtifactResult | null>(null);
  const [artifactsPending, setArtifactsPending] = useState(false);
  const artifactRequestRef = useRef(0);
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
    const parsed = MakeDomainSchema.safeParse(search.domain);
    if (parsed.success) setDomain(parsed.data);
  }, [search.domain]);

  useEffect(() => () => {
    artifactRequestRef.current += 1;
    jobStreamRef.current?.();
    jobStreamRef.current = null;
  }, []);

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

  async function checkMakeHealth() {
    setMakeHealthPending(true);
    try {
      const health = await requestMakeHealth();
      setMakeHealth(health);
      log(health.configured ? 'Make est configuré côté serveur.' : 'Make n’est pas configuré côté serveur.', health.configured ? 'success' : 'error');
    } catch (error) {
      setMakeHealth(null);
      log(error instanceof Error ? error.message : 'Contrôle Make impossible.', 'error');
    } finally {
      setMakeHealthPending(false);
    }
  }

  function appendChat(message: EngineeringChatMessage): void {
    setChatMessages((current) => [...current, message].slice(-40));
  }

  function invalidateArtifacts(): void {
    artifactRequestRef.current += 1;
    setServerArtifacts(null);
    setArtifactsPending(false);
  }

  function undo(): void {
    invalidateArtifacts();
    storeUndo();
  }

  function redo(): void {
    invalidateArtifacts();
    storeRedo();
  }

  async function loadServerArtifacts(blueprint: EngineeringBlueprint): Promise<void> {
    const requestId = ++artifactRequestRef.current;
    setServerArtifacts(null);
    setArtifactsPending(true);
    try {
      const result = await requestEngineeringArtifacts({
        blueprint,
        formats: ['stl', 'glb', 'svg', 'png'],
      });
      if (requestId !== artifactRequestRef.current) return;
      setServerArtifacts(result);
      log(`Artefacts serveur prêts : ${result.artifacts.length} fichiers, ${result.triangleCount} triangles.`, 'success');
    } catch (error) {
      if (requestId === artifactRequestRef.current) {
        log(error instanceof Error ? error.message : 'Construction des artefacts impossible.', 'error');
      }
    } finally {
      if (requestId === artifactRequestRef.current) setArtifactsPending(false);
    }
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

  function prepareGeneration(content: string, mode: GenerationMode): { nextChat: EngineeringChatMessage[]; reference: EngineeringBlueprint | null } | null {
    clearError();
    if (!content) { log('Décrivez le problème avant de générer un blueprint.', 'error'); return null; }
    invalidateArtifacts();
    jobStreamRef.current?.();
    jobStreamRef.current = null;
    setJobResult(null);
    setJobStatus(null);
    const userMessage: EngineeringChatMessage = { role: 'user', content };
    const nextChat = [...chatMessages, userMessage].slice(-40);
    setChatMessages(nextChat);
    setGenerationMode(mode);
    setPending(true);
    return { nextChat, reference: proposal ?? active };
  }

  /** Parcours historique conservé pour Arena/Hugging Face et les blueprints existants. */
  async function generate() {
    if (atelierProvider === 'make') {
      log('Utilisez le bouton Make pour ce fournisseur.', 'error');
      return;
    }
    const legacyDomain = BlueprintDomainSchema.safeParse(domain);
    if (!legacyDomain.success) {
      log('Ce domaine est disponible avec Make Agents (Gemini Orchestrator).', 'error');
      return;
    }
    const content = prompt.trim();
    const prepared = prepareGeneration(content, 'ai');
    if (!prepared) return;
    const { nextChat, reference } = prepared;
    try {
      const result = await requestEngineeringBlueprint({
        prompt: content,
        domain: legacyDomain.data,
        provider: atelierProvider,
        history: nextChat.slice(0, -1),
        ...(reference ? { previousJson: JSON.stringify(reference) } : {}),
        ...(image ? { imageBase64: image.imageBase64, imageMimeType: image.imageMimeType } : {}),
      });
      setProposal(result.blueprint);
      setProposalJson(JSON.stringify(result.blueprint, null, 2));
      setChanges(diffBlueprints(useEngineeringStore.getState().active, result.blueprint));
      setTab('diff');
      appendChat({ role: 'assistant', content: `Proposition « ${result.blueprint.title} » validée par Zod, en attente de votre acceptation.` });
      log(`Blueprint ${result.modelUsed} validé par Zod. Aucune modification active avant votre décision.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Échec AI inconnu.';
      appendChat({ role: 'assistant', content: `La génération a échoué : ${message}` });
      log(message, 'error');
    } finally {
      setPending(false);
      setGenerationMode(null);
    }
  }

  /** Le job CAD compile réellement le GLB avant la revue HITL. */
  async function generateJob() {
    if (atelierProvider === 'make') {
      log('Le job local reste disponible avec Arena ou Hugging Face ; utilisez Make pour le webhook.', 'error');
      return;
    }
    if (domain !== 'cad3d') {
      log('Le pipeline jobs compile uniquement le domaine cad3d. Utilisez le générateur IA pour les autres domaines.', 'error');
      return;
    }
    const content = prompt.trim();
    const prepared = prepareGeneration(content, 'job');
    if (!prepared) return;
    const { nextChat, reference } = prepared;
    try {
      const accepted = await createGenerationJob({
        prompt: content,
        domain,
        provider: atelierProvider,
        history: nextChat.slice(0, -1),
        ...(reference ? { previousJson: JSON.stringify(reference) } : {}),
        ...(image ? { imageBase64: image.imageBase64, imageMimeType: image.imageMimeType } : {}),
      });
      log(`Job ${accepted.jobId} créé · file ${accepted.queueBackend} · persistance ${accepted.persistent ? 'active' : 'désactivée'}.`);
      jobStreamRef.current = subscribeGenerationJob(accepted, (status) => {
        setJobStatus(status);
        const result = status.result;
        if (result) setJobResult(result);
        if (status.status === 'running') log(`Job ${accepted.jobId} en compilation…`);
        if (result?.status === 'succeeded' && result.blueprint) {
          setProposal(result.blueprint);
          setProposalJson(JSON.stringify(result.blueprint, null, 2));
          setChanges(diffBlueprints(useEngineeringStore.getState().active, result.blueprint));
          setTab('diff');
          appendChat({ role: 'assistant', content: `Proposition « ${result.blueprint.title} » compilée et validée par Zod, en attente de votre acceptation.` });
          log(`Job terminé · ${result.metrics.triangles} triangles · cacheHit ${result.metrics.cacheHit}. Aucune modification active avant votre décision.`);
        } else if (result?.status === 'failed') {
          const message = result.error?.message ?? 'Le job a échoué.';
          appendChat({ role: 'assistant', content: `La génération a échoué : ${message}` });
          log(message, 'error');
        }
        if (status.status === 'succeeded' || status.status === 'failed') {
          setPending(false);
          setGenerationMode(null);
          jobStreamRef.current = null;
        }
      }, (error) => {
        setPending(false);
        setGenerationMode(null);
        jobStreamRef.current = null;
        appendChat({ role: 'assistant', content: `Le flux du job a échoué : ${error.message}` });
        log(error.message, 'error');
      });
    } catch (error) {
      setPending(false);
      setGenerationMode(null);
      const message = error instanceof Error ? error.message : 'Échec du job inconnu.';
      appendChat({ role: 'assistant', content: `La génération a échoué : ${message}` });
      log(message, 'error');
    }
  }

  /** Appel Make dédié : le job SSE local et les providers historiques ne sont pas remplacés. */
  async function generateMake() {
    const content = prompt.trim();
    setMakeResult(null);
    setMakeStage('idle');
    const prepared = prepareGeneration(content, 'make');
    if (!prepared) return;
    setMakeStage('routing');
    const candidate = {
      jobId: crypto.randomUUID(),
      domain,
      prompt: content,
      parameters: {
        units: makeUnits,
        material: makeMaterial.trim(),
        constraints: makeConstraints.split('\n').map((value) => value.trim()).filter(Boolean),
      },
      ...(referenceImageUrl.trim() ? { referenceImageUrl: referenceImageUrl.trim() } : {}),
    };
    try {
      const parsed = MakeRequestSchema.safeParse(candidate);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(`Paramètres Make invalides${issue ? ` (${issue.path.join('.') || 'racine'}: ${issue.message})` : '.'}`);
      }
      if (image && !referenceImageUrl.trim()) {
        log('L’image locale n’est pas transmise à Make ; renseignez une URL de référence si nécessaire.', 'info');
      }
      setMakeStage('codegen');
      const result = await requestMakeGeneration(parsed.data);
      setMakeStage('validate');
      setMakeResult(result);
      setMakeStage('done');
      log('ROUTING → CODEGEN → VALIDATE → DONE', 'success');
      for (const entry of result.agentLogs) log(`Make · ${entry}`);
      log(`Make terminé · ${result.engine} · ${result.durationMs} ms.`, 'success');
    } catch (error) {
      setMakeStage('error');
      const message = error instanceof Error ? error.message : 'Échec Make inconnu.';
      appendChat({ role: 'assistant', content: `La génération Make a échoué : ${message}` });
      log(message, 'error');
    } finally {
      setPending(false);
      setGenerationMode(null);
    }
  }

  function importBlueprint() {
    clearError();
    invalidateArtifacts();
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
    const acceptedProposal = proposal;
    if (!acceptedProposal) return;
    if (accept(acceptedProposal)) {
      log('Diff accepté : nouveau blueprint actif.', 'success');
      appendChat({ role: 'assistant', content: `Blueprint « ${acceptedProposal.title} » accepté et appliqué au document.` });
      setProposal(null);
      setProposalJson('');
      setTab('summary');
      revealWorkspace();
      if (acceptedProposal.cad3d) void loadServerArtifacts(acceptedProposal);
    }
  }

  function rejectProposal() {
    const title = proposal?.title ?? 'Proposition';
    invalidateArtifacts();
    setJobResult(null);
    setJobStatus(null);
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
        <select id="engineering-provider" value={atelierProvider} onChange={(event) => {
          const parsed = AtelierProviderSchema.safeParse(event.target.value);
          if (parsed.success) {
            setAtelierProvider(parsed.data);
            setMakeResult(null);
            setMakeStage('idle');
          }
        }}>
          <option value="arena">Arena AI</option>
          <option value="huggingface">Hugging Face · Texte → 3D</option>
          <option value="make">Make Agents (Gemini Orchestrator) · défaut</option>
        </select>
        <div className="ai-provider-health">
          {atelierProvider === 'make' ? <>
            <button type="button" className="button button-secondary" onClick={() => void checkMakeHealth()} disabled={makeHealthPending}>{makeHealthPending ? 'Test Make…' : 'Tester Make'}</button>
            {makeHealth && <small className={makeHealth.configured ? 'is-success' : 'is-error'}>{makeHealth.configured ? 'Configuré côté serveur' : 'Non configuré côté serveur'}</small>}
          </> : <>
            <button type="button" className="button button-secondary" onClick={() => void checkArenaHealth()} disabled={healthPending}>{healthPending ? 'Test Arena…' : 'Tester la connexion Arena'}</button>
            {arenaHealth && <small className={arenaHealth.reachable ? 'is-success' : 'is-error'}>{arenaHealth.reachable ? `Serveur accessible${arenaHealth.model ? ` · ${arenaHealth.model}` : ''}` : arenaHealth.error ?? 'Non configuré'}</small>}
          </>}
        </div>
        <label htmlFor="engineering-domain">Domaine</label>
        <select id="engineering-domain" value={domain} onChange={(event) => {
          const parsed = MakeDomainSchema.safeParse(event.target.value);
          if (parsed.success) {
            setDomain(parsed.data);
            setMakeResult(null);
            setMakeStage('idle');
          }
        }}>{MakeDomainSchema.options.map((option) => <option key={option} value={option}>{DOMAIN_LABELS[option]}</option>)}</select>
        {atelierProvider === 'make' && <div className="make-parameters">
          <label htmlFor="make-units">Unités</label>
          <select id="make-units" value={makeUnits} onChange={(event) => setMakeUnits(event.target.value as MakeUnits)}><option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option><option value="inch">inch</option></select>
          <label htmlFor="make-material">Matériau</label>
          <input id="make-material" type="text" value={makeMaterial} onChange={(event) => setMakeMaterial(event.target.value)} placeholder="aluminium" />
          <label htmlFor="make-constraints">Contraintes (une par ligne)</label>
          <textarea id="make-constraints" rows={3} value={makeConstraints} onChange={(event) => setMakeConstraints(event.target.value)} placeholder="Tolérance ±0,1 mm&#10;Quatre trous de fixation" />
          <label htmlFor="make-reference-url">URL de référence Make (facultatif)</label>
          <input id="make-reference-url" type="url" value={referenceImageUrl} onChange={(event) => setReferenceImageUrl(event.target.value)} placeholder="https://…/reference.png" />
          <p className="muted">L’URL du scénario et sa clé restent côté serveur.</p>
        </div>}
        <div className="atelier-chat" data-testid="engineering-chat" role="log" aria-live="polite" aria-label="Discussion 3D">
          {chatMessages.length === 0
            ? <p className="muted">Décrivez la pièce ou la modification souhaitée. Le fil de discussion guidera le prochain blueprint.</p>
            : chatMessages.map((message, index) => <p key={index} className={`chat-${message.role}`}><strong>{message.role === 'user' ? 'Vous' : 'Atelier'}</strong> : {message.content}</p>)}
        </div>
        <div className="chat-actions"><button type="button" className="button button-secondary" onClick={() => setChatMessages([])} disabled={chatMessages.length === 0}>Effacer la discussion</button></div>
        <label htmlFor="engineering-prompt">Problème à résoudre</label>
        <textarea id="engineering-prompt" rows={8} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ex. Créez un support aluminium de 80 × 40 × 20 mm avec quatre trous de fixation et un chanfrein…" />
        <button className="button button-primary engineering-generate" onClick={() => { if (atelierProvider === 'make') void generateMake(); else void generate(); }} disabled={pending}>{pending
          ? generationMode === 'make' ? 'Make en cours…' : generationMode === 'job' ? 'Job SSE en compilation…' : 'Génération IA…'
          : atelierProvider === 'make' ? 'Générer avec Make Agents (Gemini Orchestrator)' : 'Générer la 3D avec IA'}</button>
        {atelierProvider !== 'make' && domain === 'cad3d' && <button type="button" className="button button-secondary engineering-generate" onClick={() => void generateJob()} disabled={pending}>Job CAO local (SSE)</button>}
        {atelierProvider === 'make' && <div className={`make-run-steps make-stage-${makeStage}`} role="status" aria-label="Progression Make">{MAKE_STEPS.map((step, index) => <span key={step}>{step}{index < MAKE_STEPS.length - 1 ? ' →' : ''}</span>)}</div>}
        {pending && <p className="muted" role="status">{generationMode === 'make'
          ? 'Le webhook est appelé côté serveur avec un timeout de 35 secondes. Le résultat reste à inspecter.'
          : generationMode === 'job'
            ? 'Le job retourne immédiatement son jobId. L’IR est validée par Zod, compilée dans un worker, puis le GLB et les exports sont inspectés avant votre décision HITL.'
            : 'Le blueprint est proposé pour revue HITL ; aucune modification active avant votre acceptation.'}</p>}
        {jobStatus && <p className="muted" role="status">État du job {jobStatus.jobId} : {jobStatus.status} · file {jobStatus.queueBackend} · non persistante.</p>}
        {lastError && <p role="alert" className="inline-error">{lastError}</p>}
        <label htmlFor="engineering-image">Image locale Arena/Hugging Face (facultatif)</label>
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
            {proposal.cad3d && <div className="hitl-preview-note" role="status"><strong>Revue avant application au document</strong><p>Le job a déjà compilé le source JSCAD dans son worker isolé et produit le GLB inspectionnable ci-dessous. Le source reste inspectable dans l’onglet JSON ; accepter applique le blueprint, rejeter laisse le modèle actif inchangé.</p></div>}
            <EngineeringView blueprint={proposal} />
          </>}
          {tab === 'json' && <pre className="json-view">{proposalJson}</pre>}
          {tab === 'diff' && <DiffTable entries={changes} />}
          <div className="toolbar"><button className="button button-primary" onClick={acceptProposal}>Accepter</button><button className="button button-secondary" onClick={rejectProposal}>Rejeter</button><button className="button button-secondary" onClick={() => setTab('json')}>Inspecter JSON</button></div>
        </section>}
        {jobResult && <Suspense fallback={<p className="muted" role="status">Chargement du viewer GLB…</p>}><JobResultPanel result={jobResult} /></Suspense>}
        {makeResult && <Suspense fallback={<p className="muted" role="status">Chargement du résultat Make…</p>}><MakeResultPanel response={makeResult} onError={(message) => log(message, 'error')} /></Suspense>}
        {artifactsPending && <p className="muted" role="status">Construction des exports STL, GLB, SVG et PNG après votre acceptation…</p>}
        {serverArtifacts && <Suspense fallback={<p className="muted" role="status">Chargement des téléchargements…</p>}><ArtifactDownloads result={serverArtifacts} onError={(message) => log(message, 'error')} /></Suspense>}
      </main>
      <aside className="panel"><h2>Console atelier</h2><div className="console" role="log" aria-live="polite">{messages.length === 0 ? <p className="muted">Aucune opération IA.</p> : messages.map((message, index) => <p key={index} className={message.level}>{message.text}</p>)}</div></aside>
    </div>
  </div></PlatformShell>;
}

function DiffTable({ entries }: { entries: BlueprintDiffEntry[] }) {
  if (!entries.length) return <p className="muted">Aucun changement : le blueprint proposé est identique à l’actif.</p>;
  return <div className="table-scroll"><table><thead><tr><th>Chemin</th><th>Type</th><th>Avant</th><th>Après</th></tr></thead><tbody>{entries.map((entry, index) => <tr key={`${entry.path}-${index}`}><td><code>{entry.path}</code></td><td>{entry.kind}</td><td><pre>{JSON.stringify(entry.before, null, 2)}</pre></td><td><pre>{JSON.stringify(entry.after, null, 2)}</pre></td></tr>)}</tbody></table></div>;
}
