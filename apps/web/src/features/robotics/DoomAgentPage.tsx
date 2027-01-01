import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import type { DoomDomain } from '@nexus-cad/unified-kernel';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  ExternalLink,
  Gauge,
  ShieldCheck,
} from 'lucide-react';
import { DOOM_AGENT_DOMAINS } from './doom-agent-catalog';
import { DoomAgentWorkspace } from './DoomAgentWorkspace';
import { DoomDomainMark } from './DoomDomainMark';
import './robotics-intro.css';
import './doom-agent-page.css';

const DOOM_AGENT_ROUTE = '/doom-solutions/doom-agent' as const;

export function DoomAgentPage() {
  const search = useSearch({ from: DOOM_AGENT_ROUTE });
  const navigate = useNavigate({ from: DOOM_AGENT_ROUTE });
  const activeDomain = search.domain ?? 'mechanical';
  const selectedDomain = DOOM_AGENT_DOMAINS.find((domain) => domain.id === activeDomain) ?? DOOM_AGENT_DOMAINS[0]!;

  const selectDomain = (domain: DoomDomain) => {
    void navigate({ to: DOOM_AGENT_ROUTE, search: { domain }, replace: true });
  };

  return <main className="robotics-intro doom-home doom-agent-page" data-page="doom-agent">
    <div className="doom-atmosphere" aria-hidden="true" />
    <header className="robotics-intro-header doom-header">
      <Link to="/" className="doom-brand" aria-label="RYAD INDUSTRIES · retour au Hub">
        <img className="doom-brand-logo" src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
        <span><strong>DOOM SOLUTIONS</strong><small>DESIGN → CODE → SIMULATE</small></span>
      </Link>
      <nav className="doom-nav" aria-label="Navigation Doom Solutions">
        <Link to="/doom-solutions">Vue d’ensemble</Link>
        <Link to="/studio/engineering">Atelier 3D</Link>
        <Link to="/engines">Moteurs</Link>
        <Link to="/">Hub</Link>
      </nav>
      <a href="#doom-agent-console" className="doom-header-cta">Console IA <ArrowRight size={15} aria-hidden="true" /></a>
    </header>

    <section className="doom-agent-hero" aria-labelledby="doom-agent-title">
      <div className="doom-agent-hero-copy">
        <p className="doom-eyebrow"><span className="doom-live-dot" /> RYAD INDUSTRIES · DOOM AGENT</p>
        <h1 id="doom-agent-title"><span>DOOM</span><strong>AGENT</strong></h1>
        <p className="doom-lead">Votre espace de travail dédié aux agents d’ingénierie. Choisissez un domaine, un fournisseur serveur et posez une question avec un historique conservé par agent pendant la session.</p>
        <div className="doom-hero-ctas">
          <a href="#doom-agent-console" className="doom-primary-cta">Ouvrir la console <ArrowRight size={17} aria-hidden="true" /></a>
          <Link to="/doom-solutions" className="doom-secondary-cta"><ArrowLeft size={15} aria-hidden="true" /> Retour à Doom Solutions</Link>
        </div>
        <div className="doom-hero-meta" aria-label="Capacités de la page">
          <span>5 DOMAINES</span><span>4 FOURNISSEURS</span><span>CHAT SERVEUR</span>
        </div>
      </div>

      <aside className="doom-agent-brief" aria-label="Agent actuellement sélectionné">
        <div className="doom-agent-brief-top"><span><Bot size={18} aria-hidden="true" /> AGENT ACTIF</span><span className="doom-agent-brief-status"><i /> AGENT SÉLECTIONNÉ</span></div>
        <div className="doom-agent-brief-identity"><DoomDomainMark domain={selectedDomain.id} size={30} /><div><p>{selectedDomain.eyebrow}</p><h2>{selectedDomain.label}</h2></div></div>
        <p>{selectedDomain.description}</p>
        <ul>{selectedDomain.capabilities.map((capability) => <li key={capability}><CheckCircle2 size={13} aria-hidden="true" />{capability}</li>)}</ul>
        {selectedDomain.toolHref && <a href={selectedDomain.toolHref} className="doom-agent-brief-tool">{selectedDomain.toolLabel}<ExternalLink size={13} aria-hidden="true" /></a>}
        <a href="#doom-agent-console" className="doom-agent-brief-action">Poser une question <ArrowRight size={14} aria-hidden="true" /></a>
      </aside>
    </section>

    <section className="doom-agent-catalog" aria-labelledby="doom-agent-catalog-title">
      <div className="doom-section-heading"><div><p className="doom-eyebrow">AGENTS / 05 DOMAINES</p><h2 id="doom-agent-catalog-title">Un agent pour chaque discipline.</h2></div><span>SÉLECTION PAR URL · HISTORIQUE PAR DOMAINE</span></div>
      <div className="doom-agent-catalog-grid">
        {DOOM_AGENT_DOMAINS.map((domain, index) => <Link
          key={domain.id}
          to={DOOM_AGENT_ROUTE}
          search={{ domain: domain.id }}
          className="doom-agent-catalog-card"
          data-domain={domain.id}
          aria-current={domain.id === activeDomain ? 'true' : undefined}
        >
          <div className="doom-agent-catalog-card-top"><span>0{index + 1}</span><DoomDomainMark domain={domain.id} size={22} /></div>
          <p>{domain.eyebrow}</p>
          <h3>{domain.label}</h3>
          <span>{domain.id === activeDomain ? 'Agent sélectionné' : 'Ouvrir cet agent'}<ArrowRight size={13} aria-hidden="true" /></span>
        </Link>)}
      </div>
    </section>

    <DoomAgentWorkspace standalone domain={activeDomain} onDomainChange={selectDomain} />

    <section className="doom-agent-principles" aria-labelledby="doom-agent-principles-title">
      <div className="doom-section-heading"><div><p className="doom-eyebrow">OPERATING NOTES / 03</p><h2 id="doom-agent-principles-title">Une console utile, sans promesse fantôme.</h2></div><ShieldCheck size={20} aria-hidden="true" /></div>
      <div className="doom-agent-principles-grid">
        <article><Gauge size={18} aria-hidden="true" /><h3>Réponses mesurables</h3><p>Le modèle utilisé et la latence de chaque réponse restent visibles dans la console.</p></article>
        <article><Bot size={18} aria-hidden="true" /><h3>Historique séparé</h3><p>Chaque domaine conserve ses propres messages pendant que vous explorez la page.</p></article>
        <article><ExternalLink size={18} aria-hidden="true" /><h3>Ateliers existants</h3><p>Les liens vers Mécanique Lab et l’Atelier 3D ouvrent les outils déjà disponibles.</p></article>
      </div>
    </section>

    <footer className="doom-footer"><span>RYAD INDUSTRIES / DOOM SOLUTIONS / DOOM AGENT</span><Link to="/doom-solutions">Doom Solutions <ArrowRight size={12} aria-hidden="true" /></Link><span>Des réponses serveur. Des hypothèses explicites.</span></footer>
  </main>;
}
