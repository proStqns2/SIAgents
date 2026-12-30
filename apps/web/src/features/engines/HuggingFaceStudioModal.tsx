import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  AiProviderSchema,
  ArenaHealthSchema,
  HuggingFaceHealthSchema,
  type AiProvider,
  type ArenaHealth,
  type EngineeringBlueprint,
  type HuggingFaceHealth,
} from '@nexus-cad/unified-kernel';
import type { CadBuildResult } from '@nexus-cad/cad-kernel';
import { ArrowRight, CheckCircle2, Download, Play, Sparkles, X } from '@nexus-cad/icons';
import { requestEngineeringBlueprint } from '../engineering/api';
import { useEngineeringStore } from '../engineering/engineering-store';
import { CadViewport } from '../engineering/CadViewport';
import { getPreferredAiProvider } from '../../lib/ai-provider';
import { EngineModal } from './EngineModal';
import { downloadTextFile } from './project-model';

const examples = [
  'Un boîtier aluminium 80 × 40 × 20 mm avec quatre trous de fixation.',
  'Un support paramétrique avec une base et deux montants.',
];

type ExecutionState = 'idle' | 'running' | 'ready' | 'error';
type ProviderHealth = ArenaHealth | HuggingFaceHealth;

export function HuggingFaceStudioModal({ onClose, onValidated }: {
  onClose: () => void;
  onValidated?: (blueprint: EngineeringBlueprint) => void;
}) {
  const accept = useEngineeringStore((state) => state.accept);
  const [provider, setProvider] = useState<AiProvider>(getPreferredAiProvider);
  const [prompt, setPrompt] = useState('');
  const [pending, setPending] = useState(false);
  const [proposal, setProposal] = useState<EngineeringBlueprint | null>(null);
  const [validated, setValidated] = useState<EngineeringBlueprint | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [executionState, setExecutionState] = useState<ExecutionState>('idle');
  const [triangleCount, setTriangleCount] = useState(0);
  const [health, setHealth] = useState<ProviderHealth | null>(null);
  const [healthPending, setHealthPending] = useState(false);
  const providerLabel = provider === 'arena' ? 'Arena AI' : 'Hugging Face';

  const resetExecution = () => {
    setValidated(null);
    setExecutionState('idle');
    setTriangleCount(0);
  };

  const checkHealth = async () => {
    setHealthPending(true);
    setError(null);
    try {
      const endpoint = provider === 'arena' ? '/api/ai/health' : '/api/ai/huggingface/health';
      const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Health HTTP ${response.status}.`);
      const payload = await response.json() as unknown;
      const parsed = provider === 'arena'
        ? ArenaHealthSchema.safeParse(payload)
        : HuggingFaceHealthSchema.safeParse(payload);
      if (!parsed.success) throw new Error(`Réponse ${providerLabel} Health invalide.`);
      setHealth(parsed.data);
    } catch (caught) {
      setHealth(null);
      setError(caught instanceof Error ? caught.message : `Test ${providerLabel} impossible.`);
    } finally {
      setHealthPending(false);
    }
  };

  const generate = async () => {
    const content = prompt.trim();
    if (!content) {
      setError('Décrivez la pièce à créer avant de générer.');
      return;
    }
    setPending(true);
    setError(null);
    setProposal(null);
    setModelUsed(null);
    resetExecution();
    try {
      const result = await requestEngineeringBlueprint({
        prompt: content,
        domain: 'cad3d',
        provider,
      });
      if (result.blueprint.domain !== 'cad3d' || !result.blueprint.cad3d) {
        throw new Error('Le modèle n’a pas retourné de section CAD 3D exploitable.');
      }
      setProposal(result.blueprint);
      setModelUsed(result.modelUsed);
    } catch (caught) {
      setProposal(null);
      setError(caught instanceof Error ? caught.message : `Génération ${providerLabel} impossible.`);
    } finally {
      setPending(false);
    }
  };

  const rejectProposal = () => {
    if (!proposal || validated) return;
    setProposal(null);
    setModelUsed(null);
    resetExecution();
    setError(null);
  };

  const validateAndExecute = () => {
    if (!proposal?.cad3d) {
      setError('Aucune section CAD 3D à valider.');
      return;
    }
    if (!accept(proposal)) {
      setError('Le blueprint a été refusé par la validation du document.');
      return;
    }
    setError(null);
    setValidated(proposal);
    setExecutionState('running');
    onValidated?.(proposal);
  };

  const handleReady = (result: CadBuildResult) => {
    setTriangleCount(result.triangleCount);
    setExecutionState('ready');
    setError(null);
  };

  const handleExecutionError = (message: string) => {
    setExecutionState('error');
    setError(message);
  };

  const exportBlueprint = () => {
    if (!validated) return;
    downloadTextFile(JSON.stringify(validated, null, 2), `blueprint-${provider}.json`, 'application/json');
  };

  const reviewTitle = executionState === 'ready'
    ? 'Maillage et exports prêts'
    : validated
      ? 'Blueprint accepté · exécution locale'
      : proposal
        ? 'Relire la proposition'
        : 'En attente d’un brief';

  return <EngineModal
    title="Texte → 3D · IA serveur"
    eyebrow="CAD GÉNÉRATIF / HITL OBLIGATOIRE"
    description={`${providerLabel} propose un blueprint JSCAD côté serveur. Vous inspectez le source et les hypothèses avant son acceptation et son exécution locale.`}
    onClose={onClose}
    wide
  >
    <div className="engine-hf-grid">
      <section className="engine-hf-brief" aria-labelledby="engine-hf-brief-title">
        <div className="engine-modal-section-heading"><span><Sparkles size={16} /></span><div><p className="eyebrow">01 / BRIEF</p><h3 id="engine-hf-brief-title">Décrire la géométrie</h3></div></div>
        <label className="engine-field" htmlFor="engine-ai-provider"><span>Fournisseur</span><select id="engine-ai-provider" value={provider} onChange={(event) => {
          const parsed = AiProviderSchema.safeParse(event.target.value);
          if (parsed.success) setProvider(parsed.data);
          setHealth(null);
          setError(null);
        }}><option value="arena">Arena AI · recommandé</option><option value="huggingface">Hugging Face</option></select></label>
        <label className="engine-field" htmlFor="engine-hf-prompt"><span>Prompt Texte → 3D</span><textarea id="engine-hf-prompt" rows={7} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ex. Créez un support aluminium de 80 × 40 × 20 mm avec quatre trous…" /></label>
        <div className="engine-hf-examples">{examples.map((example) => <button type="button" key={example} onClick={() => setPrompt(example)}>{example}</button>)}</div>
        <button type="button" className="engine-button engine-button-primary engine-hf-generate" onClick={() => void generate()} disabled={pending}><Sparkles size={14} />{pending ? `${providerLabel} prépare le blueprint…` : 'Générer le blueprint'}</button>
        <div className="engine-hf-health">
          <div><span>Contrôle serveur · {providerLabel}</span><strong>{healthPending ? 'Test en cours…' : health?.reachable ? 'Accessible' : health ? 'Inaccessible ou non configuré' : 'Non testé'}</strong></div>
          {health?.model && <small>{health.model}{health.latencyMs !== null ? ` · ${health.latencyMs} ms` : ''}</small>}
          <button type="button" className="engine-button engine-button-ghost" onClick={() => void checkHealth()} disabled={healthPending}>Tester la connexion</button>
        </div>
        {health?.error && <p className="engine-help">{health.error}</p>}
      </section>

      <section className="engine-hf-review" aria-labelledby="engine-hf-review-title">
        <div className="engine-modal-section-heading"><span><Play size={16} /></span><div><p className="eyebrow">02 / VALIDATION & EXÉCUTION</p><h3 id="engine-hf-review-title">{reviewTitle}</h3></div></div>
        {error && <p className="engine-modal-error" role="alert">{error}</p>}
        {!proposal ? <div className="engine-hf-empty"><Sparkles size={25} /><p>Aucun blueprint n’est généré automatiquement. Le bouton ci-contre appelle {providerLabel} configuré côté serveur.</p></div> : <>
          <div className="engine-hf-proposal-meta"><div><span>Titre</span><strong>{proposal.title}</strong></div><div><span>Modèle</span><strong>{modelUsed ?? 'non nommé'}</strong></div><div><span>Unités</span><strong>{proposal.units}</strong></div></div>
          {proposal.assumptions.length > 0 && <div className="engine-hf-assumptions"><p className="eyebrow">HYPOTHÈSES DÉCLARÉES</p><ul>{proposal.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul></div>}
          <details className="engine-hf-source"><summary>Source JSCAD et paramètres</summary><pre><code>{proposal.cad3d?.sourceCode}</code></pre>{proposal.cad3d && <p>{proposal.cad3d.parameters.length} paramètre(s) · {proposal.cad3d.material.albedo}</p>}</details>
          <details className="engine-hf-source"><summary>Blueprint JSON complet</summary><pre><code>{JSON.stringify(proposal, null, 2)}</code></pre></details>
          <div className="engine-hf-actions">
            {!validated ? <>
              <button type="button" className="engine-button engine-button-primary" onClick={validateAndExecute}><CheckCircle2 size={14} />Valider et exécuter</button>
              <button type="button" className="engine-button engine-button-danger" onClick={rejectProposal}><X size={14} />Refuser la proposition</button>
            </> : <span className="engine-status engine-status-success"><span className="engine-status-dot" />Blueprint validé</span>}
            {validated && <button type="button" className="engine-button engine-button-secondary" onClick={exportBlueprint}><Download size={14} />Exporter le JSON</button>}
          </div>
          {validated?.cad3d && <div className="engine-hf-execution" data-testid="engine-hf-execution">
            <p className="engine-help" role="status">{executionState === 'ready'
              ? `${triangleCount} triangles produits localement. Les boutons d’export ci-dessous utilisent les artefacts du worker.`
              : executionState === 'error'
                ? 'L’exécution locale a échoué ; aucun export de maillage n’est disponible.'
                : 'Blueprint accepté. Le worker JSCAD exécute le source et prépare les artefacts locaux.'}</p>
            <CadViewport blueprint={validated.cad3d} onError={handleExecutionError} onReady={handleReady} />
          </div>}
        </>}
      </section>
    </div>
    <div className="engine-modal-actions engine-hf-footer"><Link to="/studio/engineering" className="engine-button engine-button-ghost" onClick={onClose}>Ouvrir l’Atelier 3D <ArrowRight size={14} /></Link><span>Aucune exécution native Blender, Godot ou Unreal n’est simulée.</span></div>
  </EngineModal>;
}
