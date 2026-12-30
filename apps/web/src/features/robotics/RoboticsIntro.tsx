import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  PenTool,
  Maximize2,
  Minimize2,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
  Workflow as WorkflowIcon,
  Zap,
} from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '@nexus-cad/motion';
import './robotics-intro.css';

const INTRO_STORAGE_KEY = 'ryad.doom-solutions.intro.v1';

const ATELIERS = [
  {
    to: '/studio/robot-builder',
    number: '01',
    title: 'Atelier robotique',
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
    to: '/engines',
    number: '03',
    title: 'Moteurs 3D',
    description: 'Blender, Godot et Unreal : projet, scène, exécution et export.',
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
  const introRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [introOpen, setIntroOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !introWasSeen();
  });
  const [introBlocked, setIntroBlocked] = useState(false);
  const [introNotice, setIntroNotice] = useState<string | null>(null);
  const [introMuted, setIntroMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const closeIntro = useCallback(() => {
    introVideo.current?.pause();
    if (introRef.current?.contains(document.fullscreenElement)) void document.exitFullscreen().catch(() => undefined);
    setIntroOpen(false);
    setIntroNotice(null);
    setIsFullscreen(false);
    markIntroSeen();
  }, []);

  const openIntro = useCallback(() => {
    setIntroBlocked(false);
    setIntroNotice(null);
    setIsFullscreen(false);
    setIntroOpen(true);
  }, []);

  const playIntro = useCallback(() => {
    setIntroBlocked(false);
    setIntroNotice(null);
    const video = introVideo.current;
    if (!video) return;
    video.muted = introMuted;
    void video.play().catch(() => setIntroBlocked(true));
  }, [introMuted]);

  const toggleIntroSound = useCallback(async () => {
    const video = introVideo.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIntroMuted(nextMuted);
    setIntroBlocked(false);
    setIntroNotice(null);
    if (video.paused) {
      try { await video.play(); } catch { setIntroBlocked(true); }
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (introRef.current?.requestFullscreen) await introRef.current.requestFullscreen();
      else setIntroNotice('Le plein écran natif n’est pas disponible dans ce navigateur.');
    } catch {
      setIntroNotice('Le plein écran a été refusé. Vous pouvez utiliser les contrôles de la vidéo.');
    }
  }, []);

  useEffect(() => {
    if (!introOpen) return;
    const video = introVideo.current;
    const previousOverflow = document.body.style.overflow;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    if (video) {
      video.currentTime = 0;
      if (!reducedMotion) void video.play().catch(() => setIntroBlocked(true));
    }
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeIntro();
        return;
      }
      if (event.key !== 'Tab') return;
      const intro = introRef.current;
      if (!intro) return;
      const focusable = Array.from(intro.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], video[controls], [tabindex]:not([tabindex="-1"])'))
        .filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || !intro.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      video?.pause();
      previousFocus.current?.focus();
    };
  }, [closeIntro, introOpen, reducedMotion]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement === introRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  return <>
    <main className="robotics-intro doom-home">
      <div className="doom-atmosphere" aria-hidden="true" />
      <header className="robotics-intro-header doom-header">
        <Link to="/" className="doom-brand" aria-label="RYAD INDUSTRIES · retour au Hub">
          <img className="doom-brand-logo" src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
          <span><strong>DOOM SOLUTIONS</strong><small>DESIGN → CODE → SIMULATE</small></span>
        </Link>
        <nav className="doom-nav" aria-label="Navigation Doom Solutions">
          <Link to="/studio/robot-builder">Atelier</Link>
          <Link to="/engines">Moteurs</Link>
          <Link to="/">Hub</Link>
        </nav>
        <Link to="/studio/robot-builder" className="doom-header-cta">Ouvrir l’atelier <ArrowRight size={15} aria-hidden="true" /></Link>
      </header>

      <section className="doom-hero" aria-labelledby="doom-solutions-title">
        <div className="doom-hero-copy">
          <p className="doom-eyebrow"><span className="doom-live-dot" /> RYAD INDUSTRIES · DOOM SOLUTIONS</p>
          <h1 id="doom-solutions-title" aria-label="Doom Solutions"><span>DOOM</span><strong>SOLUTIONS</strong></h1>
          <p className="doom-lead">Le laboratoire entre en scène. Une mécanique à la hauteur de vos idées, un robot à faire évoluer et une physique qui réagit en temps réel.</p>
          <div className="doom-hero-ctas">
            <Link to="/studio/robot-builder" className="doom-primary-cta">Ouvrir l’atelier robotique <ArrowRight size={17} aria-hidden="true" /></Link>
            <button type="button" className="doom-secondary-cta" onClick={openIntro}><Play size={15} fill="currentColor" aria-hidden="true" /> Rejouer l’intro Doom Solutions</button>
          </div>
          <div className="doom-hero-meta" aria-label="Capacités du laboratoire">
            <span>DESIGN 3D</span><span>ELECTRONICS</span><span>CODE</span><span>SIMULATE</span>
          </div>
        </div>

        <div className="doom-film" aria-label="Film Doom Solutions">
          <div className="doom-film-heading"><span><i /> DOOM SOLUTIONS / TEASER</span><span>00:08 · MP4</span></div>
          <div className="doom-film-frame">
            <video controls preload="none" playsInline poster="/robotics/dr-doom-poster-fast.webp" aria-label="Teaser Doom Solutions avec musique" onPlay={(event) => { event.currentTarget.preload = 'auto'; }}>
              <source src="/robotics/dr-doom-fast.mp4" type="video/mp4" />
              Votre navigateur ne prend pas en charge la lecture MP4.
            </video>
            <div className="doom-film-scan" aria-hidden="true" />
            <button type="button" className="doom-film-intro-button" onClick={openIntro}><Play size={13} fill="currentColor" aria-hidden="true" /> Intro Doom Solutions</button>
          </div>
          <div className="doom-film-caption"><div><strong>Le laboratoire entre en scène.</strong><span>Doom Solutions · cinematic teaser</span></div><button type="button" onClick={openIntro}>DOOM <ArrowRight size={14} aria-hidden="true" /></button></div>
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

      <footer className="doom-footer"><span>RYAD INDUSTRIES / DOOM SOLUTIONS</span><Link to="/engines/unreal">Sources Unreal · Pixel Streaming MIT <ArrowRight size={12} aria-hidden="true" /></Link><span>Des ateliers fonctionnels. Pas de faux runtime.</span></footer>
    </main>

    {introOpen && typeof document !== 'undefined' ? createPortal(
      <div ref={introRef} className="doom-intro doom-intro-second" role="dialog" aria-modal="true" aria-labelledby="doom-intro-title" aria-describedby="doom-intro-description">
        <div className="doom-intro-top">
          <img src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
          <span>DOOM / INTRO</span>
          <div className="doom-intro-top-actions">
            <button type="button" onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}>{isFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}<span>{isFullscreen ? 'Quitter' : 'Plein écran'}</span></button>
            <button ref={closeButtonRef} type="button" onClick={closeIntro}>Passer l’intro <SkipForward size={15} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="doom-intro-stage">
          <video ref={introVideo} className="doom-intro-video" src="/robotics/sssss-intro-fast.mp4" poster="/robotics/sssss-poster-fast.webp" autoPlay={!reducedMotion} muted={introMuted} playsInline preload="auto" controls aria-label="Animation Doom Solutions avec musique" onEnded={closeIntro} onPlay={() => setIntroBlocked(false)} onVolumeChange={(event) => setIntroMuted(event.currentTarget.muted)} onError={() => setIntroBlocked(true)}>
            Votre navigateur ne prend pas en charge la lecture MP4.
          </video>
          <div className="doom-intro-shade" aria-hidden="true" />
          <div className="doom-intro-copy"><p>RYAD INDUSTRIES PRESENTS</p><h2 id="doom-intro-title">DOOM <span>SOLUTIONS</span></h2><p id="doom-intro-description">Le laboratoire est ouvert.</p></div>
        </div>
        <div className="doom-intro-bottom">
          <span>Intro Doom Solutions {introBlocked ? '· lecture à relancer' : ''}</span>
          {introNotice && <span className="doom-intro-notice" role="alert">{introNotice}</span>}
          <button type="button" className="doom-intro-sound" onClick={() => void toggleIntroSound()}>{introMuted ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}{introMuted ? 'Activer le son' : 'Couper le son'}</button>
          {introBlocked || reducedMotion ? <button type="button" onClick={playIntro}><Play size={14} fill="currentColor" aria-hidden="true" /> {reducedMotion ? 'Lecture manuelle' : 'Relancer la lecture'}</button> : <button type="button" onClick={closeIntro}>Passer à l’atelier <ArrowRight size={15} aria-hidden="true" /></button>}
        </div>
      </div>,
      document.body,
    ) : null}
  </>;
}
