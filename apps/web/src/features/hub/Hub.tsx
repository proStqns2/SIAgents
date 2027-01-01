import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  Box,
  CheckCircle2,
  CloudOff,
  Cpu,
  GitBranch,
  Layers,
  Play,
  Sparkles,
} from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import { SiteIcon } from '../../components/SiteIcon';
import { HomeFilm } from './HomeFilm';
import { SyncStatusBadge, useSyncStatus } from '../../components/SyncStatus';
import { useDocumentStore } from '../../store/document-store';
import { ENGINE_CATALOG } from '../../lib/engine-catalog';
import './hub.css';

const WORKSPACES = [
  {
    to: '/studio/cad-2d',
    eyebrow: '01 · DETERMINISTIC DRAFTING',
    title: 'Atelier CAD 2D',
    description: 'Dessin paramétrique, OSNAP, calques et historique transactionnel.',
    image: '/assets/theme/cover-cad-2d.webp',
    icon: 'cad-2d',
    status: 'Disponible',
  },
  {
    to: '/studio/engineering',
    eyebrow: '02 · JSCAD / THREE.JS',
    title: 'Atelier 3D & IA',
    description: 'Blueprint, maillage, matériaux et exports après validation HITL.',
    image: '/assets/theme/cover-cad-3d.webp',
    icon: 'cad-3d',
    status: 'Moteur réel',
  },
  {
    to: '/studio/mechanics-lab',
    eyebrow: '03 · RK4 / MONTE CARLO',
    title: 'Mécanique Lab',
    description: 'Montages Bac/CPGE, schémas animés, incertitudes et bilan formel.',
    image: '/assets/theme/cover-mechanical.webp',
    icon: 'simulation',
    status: 'Moteur local',
  },
  {
    to: '/workflow',
    eyebrow: '04 · DETERMINISTIC DAG',
    title: 'Workflow DAG',
    description: 'Composez des étapes vérifiables sans IA implicite ni résultat fictif.',
    image: '/assets/theme/cover-agents.webp',
    icon: 'workflow',
    status: 'Éditeur réel',
  },
] as const;

const ADVANCED_PAGES = [
  {
    to: '/mech-agent',
    title: 'MechAgent',
    detail: 'OpenSCAD WASM, paramétrique et exports mécaniques.',
    icon: 'cad-3d' as const,
  },
  {
    to: '/robotics',
    title: 'Doom Solutions',
    detail: 'Robotique, électronique, code et simulation physique.',
    icon: 'robot-logo' as const,
  },
  ...ENGINE_CATALOG.map((engine) => ({
    to: engine.route,
    title: engine.name,
    detail: engine.description,
    icon: 'cad-3d' as const,
  })),
] as const;

const DOMAINS = [
  { label: 'Mécanique', detail: 'SVD · Grübler', domain: 'mechanical', image: '/assets/theme/cover-mechanical.webp' },
  { label: 'Électronique', detail: 'MNA · transitoire', domain: 'electronics', image: '/assets/theme/cover-electronics.webp' },
  { label: 'Aérospatiale', detail: 'Multi-domaines', domain: 'multi', image: '/assets/theme/cover-aerospace.webp' },
  { label: 'Informatique', detail: 'Code · simulation', domain: 'cad3d', image: '/assets/theme/cover-agents.webp' },
] as const;

export function Hub() {
  const cadDocument = useDocumentStore((state) => state.document);
  const sync = useSyncStatus();
  const engineeringTitle = cadDocument.engineeringBlueprint?.title;

  return (
    <PlatformShell active="hub" className="hub-shell">
      <div className="hub-page">
        <section className="hub-hero" aria-labelledby="hub-title">
          <img className="hub-hero-signature" src="/assets/theme/brand-signature.webp" width="1024" height="1024" alt="" aria-hidden="true" fetchPriority="high" />
          <div className="hub-hero-copy">
            <p className="eyebrow"><span className="live-dot" /> SI AGENTS · CINEMATICS INDUSTRIES</p>
            <h1 id="hub-title">Concevoir avec<br /><span>précision.</span></h1>
            <p className="hub-kicker"><Sparkles size={15} aria-hidden="true" /> Ingénierie & modélisation IA</p>
            <p className="hub-lead">Du croquis à la géométrie vérifiable. Un studio premium pour la mécanique, l’électronique, l’aérospatiale et l’informatique.</p>
            <div className="hub-hero-actions">
              <Link to="/studio/engineering" className="hub-action hub-action-primary">Ouvrir l’atelier 3D <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link to="/studio/cad-2d" className="hub-action">Dessiner en 2D <Box size={16} aria-hidden="true" /></Link>
              <Link to="/workflow" className="hub-action hub-action-quiet"><GitBranch size={16} aria-hidden="true" /> Construire un DAG</Link>
            </div>
            <div className="hub-hero-meta" aria-label="Garanties du studio">
              <span><CheckCircle2 size={14} aria-hidden="true" /> Local-first</span>
              <span><CheckCircle2 size={14} aria-hidden="true" /> HITL</span>
              <span><CheckCircle2 size={14} aria-hidden="true" /> Zod v4</span>
            </div>
          </div>
          <div className="hub-hero-visual">
            <HomeFilm />
          </div>
        </section>

        <div className="hub-content">
        <section className="hub-domain-strip" aria-label="Domaines d’ingénierie">
          <div className="hub-domain-intro"><p className="eyebrow">EXPERTISE / 04</p><h2>Un studio, quatre langages.</h2></div>
          <div className="hub-domain-links">
            {DOMAINS.map((domain) => <Link key={domain.label} to="/studio/engineering" search={{ domain: domain.domain }} className="hub-domain-link">
              <img src={domain.image} width="1600" height="900" loading="lazy" alt="" />
              <span><strong>{domain.label}</strong><small>{domain.detail}</small></span><ArrowRight size={15} aria-hidden="true" />
            </Link>)}
          </div>
        </section>

        <section className="hub-section" aria-labelledby="workspaces-title">
          <div className="section-heading"><div><p className="eyebrow">WORKSPACES / 04</p><h2 id="workspaces-title">Un geste. Quatre environnements.</h2></div><span className="section-index">SI AGENTS / STUDIO</span></div>
          <div className="workspace-grid">
            {WORKSPACES.map((workspace) => <Link to={workspace.to} className="workspace-card" key={workspace.to}>
              <div className="workspace-card-image"><img src={workspace.image} width="1600" height="900" loading="lazy" alt="" /><span className="workspace-card-icon"><SiteIcon name={workspace.icon} size={22} /></span></div>
              <div className="workspace-card-body"><p className="eyebrow">{workspace.eyebrow}</p><h3>{workspace.title}</h3><p>{workspace.description}</p><div className="workspace-card-footer"><span className="status-badge status-success">{workspace.status}</span><ArrowRight size={17} aria-hidden="true" /></div></div>
            </Link>)}
          </div>
        </section>

        <section className="hub-section hub-advanced-section" id="advanced-pages" aria-labelledby="advanced-pages-title">
          <div className="section-heading"><div><p className="eyebrow">ADVANCED PAGES / 04</p><h2 id="advanced-pages-title">Doom Solutions & environnements avancés.</h2></div><span className="section-index">ROBOTICS · BLENDER · GODOT · UNREAL</span></div>
          <div className="hub-advanced-grid">
            {ADVANCED_PAGES.map((page) => <Link to={page.to} className="hub-advanced-card" key={page.to}>
              <SiteIcon name={page.icon} size={21} />
              <span><strong>{page.title}</strong><small>{page.detail}</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>)}
          </div>
        </section>

        <div className="hub-lower-grid">
          <section className="hub-panel local-workspace" aria-labelledby="local-title">
            <div className="panel-heading"><div><p className="eyebrow">LOCAL WORKSPACE</p><h2 id="local-title">Votre document, sans détour.</h2></div><Layers size={19} aria-hidden="true" /></div>
            <div className="local-stats"><div><strong>{cadDocument.entities.length}</strong><span>entités réelles</span></div><div><strong>{cadDocument.layers.length}</strong><span>calques ISO</span></div><div><strong>{cadDocument.revision}</strong><span>révision locale</span></div></div>
            <p className="panel-copy">{engineeringTitle ? `Blueprint actif : ${engineeringTitle}` : 'Aucun blueprint 3D actif. L’Atelier 3D reste volontairement vierge.'}</p>
            <Link to="/studio/cad-2d" className="text-link">Reprendre le CAD 2D <ArrowRight size={15} aria-hidden="true" /></Link>
          </section>

          <section className="hub-panel sync-panel" aria-labelledby="sync-title">
            <div className="panel-heading"><div><p className="eyebrow">SYNC / HONEST STATE</p><h2 id="sync-title">La file avant le cloud.</h2></div><CloudOff size={19} aria-hidden="true" /></div>
            <SyncStatusBadge />
            <p className="panel-copy">IndexedDB conserve les opérations locales. La synchronisation distante Supabase reste optionnelle et se règle dans les Paramètres.</p>
            <div className="sync-detail"><span>File locale</span><strong>{sync.pendingCount}</strong><span>Stockage</span><strong>{sync.storage === 'indexeddb' ? 'IndexedDB' : 'Mémoire'}</strong></div>
          </section>

          <section className="hub-panel domains-panel" aria-labelledby="domains-title">
            <div className="panel-heading"><div><p className="eyebrow">AI / HITL</p><h2 id="domains-title">Le bon solveur.</h2></div><Play size={18} aria-hidden="true" /></div>
            <div className="domain-list">
              <Link to="/studio/engineering" search={{ domain: 'mechanical' }}><img src="/assets/theme/cover-mechanical.webp" width="1600" height="900" loading="lazy" alt="" /><span>Mécanique<small>SVD · Grübler</small></span><ArrowRight size={15} /></Link>
              <Link to="/studio/engineering" search={{ domain: 'electronics' }}><img src="/assets/theme/cover-electronics.webp" width="1600" height="900" loading="lazy" alt="" /><span>Électronique<small>MNA · transitoire</small></span><ArrowRight size={15} /></Link>
              <Link to="/studio/engineering" search={{ domain: 'multi' }}><img src="/assets/theme/cover-aerospace.webp" width="1600" height="900" loading="lazy" alt="" /><span>Aérospatiale<small>Multi-domaines</small></span><ArrowRight size={15} /></Link>
            </div>
            <Link to="/studio/engineering" className="hub-ai-link"><Cpu size={15} aria-hidden="true" /> Ouvrir la génération IA <ArrowRight size={14} aria-hidden="true" /></Link>
          </section>
        </div>

        <footer className="hub-footer"><span>SI AGENTS / CINEMATICS INDUSTRIES</span><span>Design cinematic · ingénierie déterministe · aucune géométrie fictive</span></footer>
        </div>
      </div>
    </PlatformShell>
  );
}
