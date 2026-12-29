import { Link } from '@tanstack/react-router';
import { ArrowRight, Box, CheckCircle2, CloudOff, Code2, Cpu, GitBranch, Monitor, Workflow } from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import { SiteIcon } from '../../components/SiteIcon';
import { ENGINE_CATALOG, UNREAL_SIGNALING_URL, type EngineDefinition } from './catalog';
import { EngineSourceMeta, EngineStatus } from './EngineChrome';

const engineIcons = { blender: 'cad-3d', godot: 'simulation', unreal: 'electronics' } as const;

function runtimeState(engine: EngineDefinition) {
  if (engine.id === 'blender') return { tone: 'success' as const, label: 'Atelier Web disponible', detail: 'JSCAD/Three.js local · Blender natif non compilé' };
  if (engine.id === 'godot') return { tone: 'warning' as const, label: 'Export Godot requis', detail: 'Aucun export HTML5/WASM inclus' };
  return { tone: UNREAL_SIGNALING_URL ? 'warning' as const : 'neutral' as const, label: UNREAL_SIGNALING_URL ? 'URL WebRTC configurée' : 'Déconnecté', detail: UNREAL_SIGNALING_URL ? 'Connexion manuelle requise' : 'URL de signalisation non configurée' };
}

function EngineCard({ engine }: { engine: EngineDefinition }) {
  const state = runtimeState(engine);
  return (
    <article className={`engine-card engine-card-${engine.id}`}>
      <div className="engine-card-top">
        <span className="engine-card-icon"><SiteIcon name={engineIcons[engine.id]} size={25} /></span>
        <EngineStatus tone={state.tone}>{state.label}</EngineStatus>
      </div>
      <p className="eyebrow">{engine.eyebrow}</p>
      <h2>{engine.name}</h2>
      <p className="engine-card-description">{engine.description}</p>
      <EngineSourceMeta engine={engine} />
      <p className="engine-source-note">{engine.sourceNote}</p>
      <div className="engine-card-runtime"><span>Connexion / compilation</span><strong>{state.detail}</strong></div>
      <Link to={engine.route} className="engine-open-button">Ouvrir l’atelier <ArrowRight size={15} /></Link>
    </article>
  );
}

export function Engines() {
  return (
    <PlatformShell active="engines" className="engines-shell">
      <main className="engines-page engines-hub-page">
        <section className="engines-hub-hero">
          <div>
            <p className="eyebrow"><span className="live-dot" /> OBSIDIAN / ENGINE LAB</p>
            <h1>Des moteurs.<br /><span>Des ateliers réels.</span></h1>
            <p className="engines-hub-lead">Blender, Godot et Unreal Engine dans un même espace de travail. Les sources restent externes, les runtimes sont configurés explicitement et aucune compilation n’est simulée.</p>
          </div>
          <div className="engines-hub-orbit" aria-label="Trois moteurs, trois runtimes distincts">
            <span><Box size={18} /> Blender</span><span><Code2 size={18} /> Godot</span><span><Cpu size={18} /> Unreal</span>
            <small>SOURCE ≠ RUNTIME</small>
          </div>
        </section>

        <section className="engines-hub-section" aria-labelledby="engines-catalog-title">
          <div className="engines-section-heading"><div><p className="eyebrow">CATALOGUE / 03</p><h2 id="engines-catalog-title">Choisir un atelier</h2></div><span>GitHub · licences · état réel</span></div>
          <div className="engines-card-grid">{ENGINE_CATALOG.map((engine) => <EngineCard key={engine.id} engine={engine} />)}</div>
        </section>

        <section className="engines-hub-notes" aria-label="Conditions d’exécution">
          <article><Monitor size={18} /><div><h3>Web local</h3><p>Blender utilise le worker JSCAD et Three.js déjà présents dans l’application. Ce n’est pas un Blender natif compilé.</p></div></article>
          <article><GitBranch size={18} /><div><h3>Export externe</h3><p>Godot nécessite un export HTML5/WASM Godot 4 dans <code>public/engines/godot</code> ou une URL configurée.</p></div></article>
          <article><CloudOff size={18} /><div><h3>WebRTC externe</h3><p>Unreal nécessite un build licencié et un serveur Pixel Streaming. Le dépôt officiel reste soumis à l’EULA Epic Games.</p></div></article>
        </section>
        <footer className="engines-hub-footer"><span><CheckCircle2 size={13} /> Aucun C++ natif dans le bundle Vercel</span><span><Workflow size={13} /> États non configurés · jamais simulés</span></footer>
      </main>
    </PlatformShell>
  );
}
