import { Link } from '@tanstack/react-router';
import { useReducedMotion } from '@nexus-cad/motion';
import {
  ArrowRight,
  Box,
  CheckCircle2,
  CloudOff,
  GitBranch,
  Layers,
  Play,
} from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import { SiteIcon } from '../../components/SiteIcon';
import { SyncStatusBadge, useSyncStatus } from '../../components/SyncStatus';
import { useDocumentStore } from '../../store/document-store';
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
    title: 'Atelier 3D CAD',
    description: 'Compilez un blueprint JSCAD, inspectez le maillage et exportez.',
    image: '/assets/theme/cover-cad-3d.webp',
    icon: 'cad-3d',
    status: 'Moteur réel',
  },
  {
    to: '/workflow',
    eyebrow: '03 · DETERMINISTIC DAG',
    title: 'Workflow DAG',
    description: 'Composez, reliez et exécutez des étapes vérifiables sans IA implicite.',
    image: '/assets/theme/cover-agents.webp',
    icon: 'workflow',
    status: 'Éditeur réel',
  },
  {
    to: '/robotics',
    eyebrow: '04 · ROBOTICS LAB',
    title: 'Robot Lab',
    description: 'Design 3D, électronique, code Arduino et simulation physique.',
    image: '/robotics/robot-grid.png',
    icon: 'assembly',
    status: 'Pipeline complet',
  },
] as const;

export function Hub() {
  const cadDocument = useDocumentStore((state) => state.document);
  const sync = useSyncStatus();
  const reducedMotion = useReducedMotion();
  const engineeringTitle = cadDocument.engineeringBlueprint?.title;

  return (
    <PlatformShell active="hub" className="hub-shell">
      <div className="hub-page">
        <section className="hub-hero">
          <div className="hub-hero-copy">
            <p className="eyebrow"><span className="live-dot" /> OBSIDIAN RIM-LIGHT · ENGINEERING OS</p>
            <h1>Concevoir avec<br /><span>précision.</span></h1>
            <p className="hub-lead">Un environnement d’ingénierie deterministic-first pour passer du croquis au solide, puis à un workflow vérifiable.</p>
            <div className="hub-hero-actions">
              <Link to="/studio/cad-2d" className="hub-action hub-action-primary">Ouvrir l’atelier <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link to="/workflow" className="hub-action">Construire un DAG <GitBranch size={16} aria-hidden="true" /></Link>
              <Link to="/engines" className="hub-action">Ouvrir les moteurs <Box size={16} aria-hidden="true" /></Link>
              <Link to="/robotics" className="hub-action"><SiteIcon name="robot-logo" size={17} /> Robot Lab</Link>
            </div>
            <div className="hub-hero-meta">
              <span><CheckCircle2 size={14} aria-hidden="true" /> Zod v4</span>
              <span><CheckCircle2 size={14} aria-hidden="true" /> Local-first</span>
              <span><CheckCircle2 size={14} aria-hidden="true" /> HITL</span>
            </div>
          </div>
          <div className="hub-hero-visual">
            <picture>
              <source media="(max-width: 768px)" srcSet="/assets/theme/hero-1280.webp" />
              <img src="/assets/theme/hero-1920.webp" width="1920" height="1080" alt="Composition technique Obsidian avec halo froid et lignes de blueprint" fetchPriority="high" />
            </picture>
            {!reducedMotion && (
              <video className="hub-hero-video" controls preload="none" playsInline poster="/assets/theme/hero-1280.webp" aria-label="Animation du halo Obsidian">
                <source src="/assets/theme/hero-1280.mp4" type="video/mp4" />
              </video>
            )}
            <div className="hero-visual-label"><span>RIM / 01</span><span>1920 × 1080</span></div>
          </div>
        </section>

        <section className="hub-section" aria-labelledby="workspaces-title">
          <div className="section-heading"><div><p className="eyebrow">WORKSPACES / 04</p><h2 id="workspaces-title">Un geste. Quatre environnements.</h2></div><span className="section-index">NEXUS / LAB</span></div>
          <div className="workspace-grid">
            {WORKSPACES.map((workspace) => {
              return (
                <Link to={workspace.to} className="workspace-card" key={workspace.to}>
                  <div className="workspace-card-image"><img src={workspace.image} width="1600" height="900" loading="lazy" alt="" /><span className="workspace-card-icon"><SiteIcon name={workspace.icon} size={22} /></span></div>
                  <div className="workspace-card-body"><p className="eyebrow">{workspace.eyebrow}</p><h3>{workspace.title}</h3><p>{workspace.description}</p><div className="workspace-card-footer"><span className="status-badge status-success">{workspace.status}</span><ArrowRight size={17} aria-hidden="true" /></div></div>
                </Link>
              );
            })}
          </div>
        </section>

        <div className="hub-lower-grid">
          <section className="hub-panel local-workspace" aria-labelledby="local-title">
            <div className="panel-heading"><div><p className="eyebrow">LOCAL WORKSPACE</p><h2 id="local-title">Votre document, sans détour.</h2></div><Layers size={19} aria-hidden="true" /></div>
            <div className="local-stats">
              <div><strong>{cadDocument.entities.length}</strong><span>entités réelles</span></div>
              <div><strong>{cadDocument.layers.length}</strong><span>calques ISO</span></div>
              <div><strong>{cadDocument.revision}</strong><span>révision locale</span></div>
            </div>
            <p className="panel-copy">{engineeringTitle ? `Blueprint actif : ${engineeringTitle}` : 'Aucun blueprint 3D actif. L’Atelier 3D reste volontairement vierge.'}</p>
            <Link to="/studio/cad-2d" className="text-link">Reprendre le CAD 2D <ArrowRight size={15} aria-hidden="true" /></Link>
          </section>

          <section className="hub-panel sync-panel" aria-labelledby="sync-title">
            <div className="panel-heading"><div><p className="eyebrow">SYNC / HONEST STATE</p><h2 id="sync-title">La file avant le cloud.</h2></div><CloudOff size={19} aria-hidden="true" /></div>
            <SyncStatusBadge />
            <p className="panel-copy">IndexedDB conserve les opérations locales. BroadcastChannel porte uniquement la presence éphémère. Supabase distant n’est pas configuré dans cette session.</p>
            <div className="sync-detail"><span>File locale</span><strong>{sync.pendingCount}</strong><span>Stockage</span><strong>{sync.storage === 'indexeddb' ? 'IndexedDB' : 'Mémoire'}</strong></div>
          </section>

          <section className="hub-panel domains-panel" aria-labelledby="domains-title">
            <div className="panel-heading"><div><p className="eyebrow">DOMAIN LIBRARY</p><h2 id="domains-title">Le bon solveur.</h2></div><Play size={18} aria-hidden="true" /></div>
            <div className="domain-list">
              <Link to="/studio/engineering"><img src="/assets/theme/cover-mechanical.webp" width="1600" height="900" loading="lazy" alt="" /><span>Mécanique<small>SVD · Grübler</small></span><ArrowRight size={15} /></Link>
              <Link to="/studio/engineering"><img src="/assets/theme/cover-electronics.webp" width="1600" height="900" loading="lazy" alt="" /><span>Électronique<small>MNA · transitoire</small></span><ArrowRight size={15} /></Link>
              <div className="domain-unavailable"><img src="/assets/theme/cover-aerospace.webp" width="1600" height="900" loading="lazy" alt="" /><span>Aérospatial<small>À développer</small></span><ArrowRight size={15} /></div>
            </div>
          </section>
        </div>

        <footer className="hub-footer"><span>NEXUS / OBSIDIAN RIM-LIGHT</span><span>Déterminisme avant IA · Aucune géométrie fictive injectée</span></footer>
      </div>
    </PlatformShell>
  );
}
