import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  Box,
  CheckCircle2,
  CloudOff,
  Code2,
  Cpu,
  Download,
  GitBranch,
  Monitor,
  Play,
  Settings2,
  Sparkles,
  Workflow,
} from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import { SiteIcon } from '../../components/SiteIcon';
import { useDocumentStore } from '../../store/document-store';
import { ENGINE_CATALOG, type EngineDefinition, type EngineId } from './catalog';
import { EngineStatus } from './EngineChrome';
import { EngineDesignSequence } from './EngineDesignSequence';
import { EngineRepositoryModal } from './EngineRepositoryModal';
import { EngineRuntimeModal } from './EngineRuntimeModal';
import { HuggingFaceStudioModal } from './HuggingFaceStudioModal';
import { effectiveEngineRuntimeUrl } from './engine-runtime';

const engineIcons = { blender: 'cad-3d', godot: 'simulation', unreal: 'electronics' } as const;

function runtimeState(engine: EngineDefinition) {
  if (engine.id === 'blender') return { tone: 'success' as const, label: 'Atelier Web disponible', detail: 'JSCAD/Three.js local · Blender natif non compilé' };
  const configured = effectiveEngineRuntimeUrl(engine.id);
  if (engine.id === 'godot') return configured
    ? { tone: 'warning' as const, label: 'Export configuré', detail: 'URL enregistrée · chargement manuel requis' }
    : { tone: 'warning' as const, label: 'Export requis', detail: 'Aucun export HTML5/WASM inclus' };
  return configured
    ? { tone: 'warning' as const, label: 'WebRTC configuré', detail: 'URL enregistrée · connexion manuelle requise' }
    : { tone: 'neutral' as const, label: 'Déconnecté', detail: 'URL de signalisation non configurée' };
}

function EngineCard({ engine, index, onRepository, onRuntime, onHf }: {
  engine: EngineDefinition;
  index: number;
  onRepository: (engine: EngineDefinition) => void;
  onRuntime: (engine: EngineId) => void;
  onHf: () => void;
}) {
  const state = runtimeState(engine);
  return <article className={`engine-lab-card engine-lab-card-${engine.id}`}>
    <div className="engine-lab-card-top"><span className="engine-lab-index">0{index + 1}</span><EngineStatus tone={state.tone}>{state.label}</EngineStatus></div>
    <div className="engine-lab-card-identity"><span className="engine-card-icon"><SiteIcon name={engineIcons[engine.id]} size={24} /></span><div><p className="eyebrow">{engine.eyebrow}</p><h2>{engine.name}</h2></div></div>
    <p className="engine-lab-card-description">{engine.description}</p>
    <dl className="engine-lab-card-meta"><div><dt>Dépôt</dt><dd><a href={engine.repository} target="_blank" rel="noreferrer">GitHub <ArrowRight size={11} /></a></dd></div><div><dt>Licence</dt><dd><a href={engine.licenseUrl} target="_blank" rel="noreferrer">{engine.license}</a></dd></div></dl>
    <div className="engine-lab-card-runtime"><span>EXÉCUTION RÉELLE</span><strong>{state.detail}</strong></div>
    <div className="engine-lab-card-actions"><Link to={engine.route} className="engine-button engine-button-primary">Ouvrir l’atelier <ArrowRight size={14} /></Link><button type="button" className="engine-button engine-button-ghost" onClick={() => onRepository(engine)}><GitBranch size={13} />Sources</button><button type="button" className="engine-button engine-button-ghost" onClick={() => onRuntime(engine.id)}><Settings2 size={13} />Runtime</button>{engine.id === 'blender' && <button type="button" className="engine-button engine-button-secondary" onClick={onHf}><Sparkles size={13} />Texte → 3D</button>}</div>
  </article>;
}

const workflow = [
  { number: '01', label: 'SOURCE', title: 'Choisir le dépôt', copy: 'Repositories officiels, licences et exemples NEXUS.', icon: GitBranch },
  { number: '02', label: 'CONFIGURATION', title: 'Activer le bon runtime', copy: 'URL ou worker local, sans état fictif.', icon: Settings2 },
  { number: '03', label: 'VALIDATION', title: 'Relire le blueprint', copy: 'Hugging Face propose, vous acceptez ou refusez.', icon: Sparkles },
  { number: '04', label: 'EXÉCUTION', title: 'Compiler et exporter', copy: 'JSCAD, STL, OBJ ou GLB réellement produits.', icon: Download },
] as const;

export function Engines() {
  const [repositoryEngine, setRepositoryEngine] = useState<EngineDefinition | null>(null);
  const [runtimeEngine, setRuntimeEngine] = useState<EngineId | null>(null);
  const [hfOpen, setHfOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const activeBlueprint = useDocumentStore((state) => state.document.engineeringBlueprint);

  return <PlatformShell active="engines" className="engines-shell">
    <main className="engines-page engine-lab-page">
      <section className="engine-lab-hero">
        <div className="engine-lab-hero-copy"><p className="eyebrow"><span className="live-dot" /> OBSIDIAN / ENGINE LAB</p><h1>Du texte au modèle 3D.<br /><span>Avec des runtimes réels.</span></h1><p className="engine-lab-lead">Un parcours unique pour choisir une source, configurer un moteur, valider une génération IA et exporter une géométrie. Aucun runtime natif n’est simulé.</p><div className="engine-lab-hero-actions"><button type="button" className="engine-button engine-button-primary" onClick={() => setHfOpen(true)}><Sparkles size={15} />Créer en Texte → 3D</button><Link to="/engines/blender" className="engine-button engine-button-secondary">Ouvrir l’atelier Blender <ArrowRight size={14} /></Link></div><div className="engine-lab-guarantees"><span><CheckCircle2 size={13} />HITL obligatoire</span><span><CheckCircle2 size={13} />Worker JSCAD local</span><span><CheckCircle2 size={13} />Exports réels</span></div></div>
        <aside className="engine-lab-console" aria-label="Parcours de production"><div className="engine-lab-console-heading"><span><Workflow size={15} />PARCOURS / 04</span><span>ORDONNÉ</span></div><ol>{workflow.map((step) => <li key={step.number}><span className="engine-lab-step-number">{step.number}</span><div><small>{step.label}</small><strong>{step.title}</strong><p>{step.copy}</p></div><step.icon size={15} /></li>)}</ol><div className="engine-lab-console-footer"><span className="live-dot" /> SOURCE ≠ RUNTIME · ÉTATS EXPLICITES</div></aside>
      </section>

      <EngineDesignSequence />

      {notice && <div className="engine-lab-notice" role="status"><CheckCircle2 size={15} />{notice}<button type="button" onClick={() => setNotice(null)} aria-label="Fermer la notification">×</button></div>}

      <section className="engine-lab-section" aria-labelledby="engines-catalog-title"><div className="engines-section-heading"><div><p className="eyebrow">CATALOGUE / 03 ATELIERS</p><h2 id="engines-catalog-title">Choisir un environnement</h2></div><span>GitHub · licences · état réel</span></div><div className="engine-lab-grid">{ENGINE_CATALOG.map((engine, index) => <EngineCard key={engine.id} engine={engine} index={index} onRepository={setRepositoryEngine} onRuntime={setRuntimeEngine} onHf={() => setHfOpen(true)} />)}</div></section>

      <section className="engine-lab-bottom-grid" aria-label="État du workspace et limites d’exécution">
        <article className="engine-lab-panel"><div className="engine-lab-panel-heading"><div><p className="eyebrow">WORKSPACE ACTIF</p><h2>{activeBlueprint ? activeBlueprint.title : 'Aucun blueprint actif'}</h2></div><Box size={18} /></div><p>{activeBlueprint ? `Révision locale · ${activeBlueprint.domain} · prêt à être rechargé dans l’atelier.` : 'Le workspace reste vierge jusqu’à une validation HITL. Aucune géométrie de démonstration n’est injectée.'}</p><Link to={activeBlueprint ? '/studio/engineering' : '/engines/blender'} className="engine-button engine-button-secondary">{activeBlueprint ? 'Ouvrir l’Atelier 3D' : 'Commencer avec Blender'} <ArrowRight size={14} /></Link></article>
        <article className="engine-lab-panel"><div className="engine-lab-panel-heading"><div><p className="eyebrow">CONDITIONS D’EXÉCUTION</p><h2>Ce que ce bundle peut faire</h2></div><Monitor size={18} /></div><ul className="engine-lab-capabilities"><li><Play size={13} /><span><strong>Blender Web</strong> · compilation JSCAD et exports du maillage.</span></li><li><CloudOff size={13} /><span><strong>Godot</strong> · un export HTML5/WASM réel est nécessaire.</span></li><li><Cpu size={13} /><span><strong>Unreal</strong> · un build licencié et Pixel Streaming sont nécessaires.</span></li></ul></article>
      </section>
      <footer className="engines-hub-footer"><span><Code2 size={13} /> Aucun C++ natif dans le bundle Vercel</span><span><GitBranch size={13} /> Sources externes · runtimes explicites</span></footer>
    </main>
    {repositoryEngine && <EngineRepositoryModal engine={repositoryEngine} onClose={() => setRepositoryEngine(null)} />}
    {runtimeEngine && <EngineRuntimeModal engine={runtimeEngine} onClose={() => setRuntimeEngine(null)} onSaved={(url) => setNotice(`${runtimeEngine === 'unreal' ? 'Signalisation' : 'Runtime'} configuré : ${url}`)} />}
    {hfOpen && <HuggingFaceStudioModal onClose={() => setHfOpen(false)} onValidated={(blueprint) => setNotice(`Blueprint « ${blueprint.title} » validé. Exécution JSCAD locale demandée.`)} />}
  </PlatformShell>;
}
