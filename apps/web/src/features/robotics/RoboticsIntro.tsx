import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  PenTool,
  Play,
  SkipForward,
  Workflow as WorkflowIcon,
  Zap,
} from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useReducedMotion } from '@nexus-cad/motion';
import './robotics-intro.css';

const INTRO_STORAGE_KEY = 'nexus.dr-doom.intro.v1';

const ATELIERS = [
  {
    to: '/studio/robot-builder',
    number: '01',
    title: 'Robot Lab',
    description: 'Dessine, câble, code et observe la physique.',
    icon: Zap,
    tag: 'ATELIER PRINCIPAL',
  },
  {
    to: '/studio/cad-2d',
    number: '02',
    title: 'CAD 2D',
    description: 'Dessin paramétrique, OSNAP et calques.',
    icon: PenTool,
    tag: 'PRÉCISION',
  },
  {
    to: '/studio/engineering',
    number: '03',
    title: 'Atelier 3D',
    description: 'JSCAD, maillage et exports OBJ, STL ou GLB.',
    icon: Box,
    tag: 'MOTEUR RÉEL',
  },
  {
    to: '/workflow',
    number: '04',
    title: 'Workflow DAG',
    description: 'Compose des étapes vérifiables, sans détour.',
    icon: WorkflowIcon,
    tag: 'DÉTERMINISTE',
  },
] as const;

function introWasSeen() {
  try {
    return window.sessionStorage.getItem(INTRO_STORAGE_KEY) === 'seen';
  } catch {
    return false;
  }
}

function markIntroSeen() {
  try {
    window.sessionStorage.setItem(INTRO_STORAGE_KEY, 'seen');
  } catch {
    // The intro can still be dismissed when storage is unavailable.
  }
}

export function RoboticsIntro() {
  const reducedMotion = useReducedMotion();
  const introVideo = useRef<HTMLVideoElement>(null);
  const [introOpen, setIntroOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !introWasSeen();
  });
  const [introBlocked, setIntroBlocked] = useState(false);

  const closeIntro = useCallback(() => {
    introVideo.current?.pause();
    setIntroOpen(false);
    markIntroSeen();
  }, []);

  const openIntro = useCallback(() => {
    setIntroBlocked(false);
    setIntroOpen(true);
  }, []);

  const playIntro = useCallback(() => {
    setIntroBlocked(false);
    const video = introVideo.current;
    if (!video) return;
    void video.play().catch(() => setIntroBlocked(true));
  }, []);

  useEffect(() => {
    if (!introOpen) return;
    const video = introVideo.current;
    if (video) {
      video.currentTime = 0;
      if (!reducedMotion) void video.play().catch(() => setIntroBlocked(true));
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeIntro();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeIntro, introOpen, reducedMotion]);

  return <>
    <main className="robotics-intro doom-home">
      <div className="doom-atmosphere" aria-hidden="true" />
      <header className="robotics-intro-header doom-header">
        <Link to="/" className="doom-brand" aria-label="RYAD INDUSTRIES · retour au Hub">
          <img className="doom-brand-logo" src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
          <span><strong>ROBOTICS LAB</strong><small>DESIGN → CODE → SIMULATE</small></span>
        </Link>
        <nav className="doom-nav" aria-label="Navigation Dr Doom">
          <Link to="/studio/robot-builder">Atelier</Link>
          <Link to="/engines">Moteurs</Link>
          <Link to="/">Hub</Link>
        </nav>
        <Link to="/studio/robot-builder" className="doom-header-cta">Entrer dans le Lab <ArrowRight size={15} aria-hidden="true" /></Link>
      </header>

      <section className="doom-hero" aria-labelledby="dr-doom-title">
        <div className="doom-hero-copy">
          <p className="doom-eyebrow"><span className="doom-live-dot" /> RYAD INDUSTRIES · ROBOTICS LAB</p>
          <h1 id="dr-doom-title" aria-label="Dr Doom"><span>DR</span><strong>DOOM</strong></h1>
          <p className="doom-lead">Le laboratoire entre en scène. Une mécanique à la hauteur de vos idées, un robot à faire évoluer et une physique qui réagit en temps réel.</p>
          <div className="doom-hero-ctas">
            <Link to="/studio/robot-builder" className="doom-primary-cta">Ouvrir le Robot Lab <ArrowRight size={17} aria-hidden="true" /></Link>
            <button type="button" className="doom-secondary-cta" onClick={openIntro}><Play size={15} fill="currentColor" aria-hidden="true" /> Rejouer l’intro SSSSS</button>
          </div>
          <div className="doom-hero-meta" aria-label="Capacités du laboratoire">
            <span>DESIGN 3D</span><span>ELECTRONICS</span><span>CODE</span><span>SIMULATE</span>
          </div>
        </div>

        <div className="doom-film" aria-label="Film Dr Doom">
          <div className="doom-film-heading"><span><i /> DR DOOM / TEASER</span><span>00:08 · MP4</span></div>
          <div className="doom-film-frame">
            <video controls preload="metadata" playsInline poster="/robotics/dr-doom-poster.webp" aria-label="Teaser Dr Doom">
              <source src="/robotics/dr-doom.mp4" type="video/mp4" />
              Votre navigateur ne prend pas en charge la lecture MP4.
            </video>
            <div className="doom-film-scan" aria-hidden="true" />
            <button type="button" className="doom-film-intro-button" onClick={openIntro}><Play size={13} fill="currentColor" aria-hidden="true" /> Intro SSSSS</button>
          </div>
          <div className="doom-film-caption"><div><strong>Le laboratoire entre en scène.</strong><span>Dr Doom · cinematic teaser</span></div><button type="button" onClick={openIntro}>SSSSS <ArrowRight size={14} aria-hidden="true" /></button></div>
        </div>
      </section>

      <section className="doom-workshops" aria-labelledby="doom-workshops-title">
        <div className="doom-section-heading"><div><p className="doom-eyebrow">THE LAB / 04</p><h2 id="doom-workshops-title">Des outils. Pas des maquettes.</h2></div><span>CHOISIS TON ATELIER <ArrowRight size={14} aria-hidden="true" /></span></div>
        <div className="doom-workshop-grid">
          {ATELIERS.map(({ to, number, title, description, icon: Icon, tag }) => <Link to={to} className="doom-workshop-card" key={to}>
            <div className="doom-workshop-card-top"><span>{number}</span><Icon size={19} aria-hidden="true" /></div>
            <p className="doom-workshop-tag">{tag}</p><h3>{title}</h3><p>{description}</p><span className="doom-workshop-link">Ouvrir <ArrowRight size={14} aria-hidden="true" /></span>
          </Link>)}
        </div>
      </section>

      <footer className="doom-footer"><span>RYAD INDUSTRIES / DR DOOM</span><Link to="/engines/unreal">Sources Unreal · Pixel Streaming MIT <ArrowRight size={12} aria-hidden="true" /></Link><span>Des ateliers fonctionnels. Pas de faux runtime.</span></footer>
    </main>

    {introOpen && <div className="doom-intro" role="dialog" aria-modal="true" aria-label="Animation d’intro Dr Doom">
      <video ref={introVideo} className="doom-intro-video" src="/robotics/sssss-intro.mp4" poster="/robotics/sssss-poster.webp" autoPlay={!reducedMotion} muted playsInline preload="auto" controls={reducedMotion || introBlocked} aria-label="Animation Dr Doom SSSSS" onEnded={closeIntro} onPlay={() => setIntroBlocked(false)} onError={() => setIntroBlocked(true)}>
        Votre navigateur ne prend pas en charge la lecture MP4.
      </video>
      <div className="doom-intro-shade" aria-hidden="true" />
      <div className="doom-intro-top"><img src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" /><span>SSSSS / INTRO</span><button type="button" onClick={closeIntro}>Passer l’intro <SkipForward size={15} aria-hidden="true" /></button></div>
      <div className="doom-intro-copy"><p>RYAD INDUSTRIES PRESENTS</p><h2>DR <span>DOOM</span></h2><p>Le laboratoire est ouvert.</p></div>
      <div className="doom-intro-bottom"><span>Animation SSSSS · Dr Doom</span>{introBlocked || reducedMotion ? <button type="button" onClick={playIntro}><Play size={14} fill="currentColor" aria-hidden="true" /> {reducedMotion ? 'Lecture manuelle' : 'Relancer la lecture'}</button> : <button type="button" onClick={closeIntro}>Entrer dans le Lab <ArrowRight size={15} aria-hidden="true" /></button>}</div>
    </div>}
  </>;
}
