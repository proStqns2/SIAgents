import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Maximize2,
  Minimize2,
  Monitor,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '@nexus-cad/motion';
import { ENGINE_CATALOG } from '../../lib/engine-catalog';
import { DoomAgentWorkspace } from './DoomAgentWorkspace';
import './robotics-intro.css';

const INTRO_STORAGE_KEY = 'ryad.doom-solutions.intro.v1';

const ENVIRONMENT_ICONS = {
  blender: Box,
  godot: WorkflowIcon,
  unreal: Monitor,
} as const;

const TEASER_END_CARD_LEAD_TIME = 2;

function DoomTeaser({ onOpenIntro }: { onOpenIntro: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [showEndLogo, setShowEndLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateEndCard = (time: number, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setShowEndLogo(time >= Math.max(0, duration - TEASER_END_CARD_LEAD_TIME));
  };

  return <div className="doom-film">
    <div className="doom-film-heading"><span><i /> DOOM SOLUTIONS / TEASER</span><span>00:08 · MP4</span></div>
    <div className="doom-film-frame">
      <video
        ref={videoRef}
        controls
        preload="metadata"
        playsInline
        poster="/robotics/dr-doom-poster-fast.webp"
        aria-label="Teaser Doom Solutions avec musique"
        onPlay={() => { setShowEndLogo(false); setError(null); }}
        onLoadedMetadata={(event) => updateEndCard(event.currentTarget.currentTime, event.currentTarget.duration)}
        onTimeUpdate={(event) => updateEndCard(event.currentTarget.currentTime, event.currentTarget.duration)}
        onSeeked={(event) => updateEndCard(event.currentTarget.currentTime, event.currentTarget.duration)}
        onEnded={(event) => { setShowEndLogo(true); updateEndCard(event.currentTarget.currentTime, event.currentTarget.duration); }}
        onError={() => setError('La vidéo locale est momentanément indisponible.')}
      >
        <source src="/robotics/dr-doom-fast.mp4" type="video/mp4" />
        Votre navigateur ne prend pas en charge la lecture MP4.
      </video>
      <div className="doom-film-scan" aria-hidden="true" />
      {showEndLogo && <div className="doom-film-end-logo" role="status">
        <img src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
        <span>RYAD INDUSTRIES · FIN DU TEASER</span>
      </div>}
    </div>
    <div className="doom-film-caption"><div><strong>Le laboratoire entre en scène.</strong><span>Doom Solutions · cinematic teaser</span></div><button type="button" onClick={onOpenIntro}><Play size={13} fill="currentColor" aria-hidden="true" /> Intro Doom Solutions</button></div>
    {error && <p className="doom-film-error" role="alert">{error}</p>}
  </div>;
}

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
          <Link to="/doom-solutions/doom-agent">Doom Agent</Link>
          <Link to="/engines">Moteurs</Link>
          <a href="#doom-environments">Advanced pages</a>
          <Link to="/">Hub</Link>
        </nav>
        <a href="#doom-agents" className="doom-header-cta">Agents IA <ArrowRight size={15} aria-hidden="true" /></a>
      </header>

      <section className="doom-hero" aria-labelledby="doom-solutions-title">
        <div className="doom-hero-copy">
          <p className="doom-eyebrow"><span className="doom-live-dot" /> RYAD INDUSTRIES · DOOM SOLUTIONS</p>
          <h1 id="doom-solutions-title" aria-label="Doom Solutions"><span>DOOM</span><strong>SOLUTIONS</strong></h1>
          <p className="doom-lead">Des agents d’ingénierie pour la mécanique, l’électronique, le génie civil et l’informatique. Des réponses du serveur IA, des outils déterministes et des hypothèses toujours explicites.</p>
          <div className="doom-hero-ctas">
            <a href="#doom-agents" className="doom-primary-cta">Explorer les agents <ArrowRight size={17} aria-hidden="true" /></a>
            <Link to="/doom-solutions/doom-agent" className="doom-secondary-cta">Ouvrir la page Doom Agent <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          <div className="doom-hero-meta" aria-label="Capacités du laboratoire">
            <span>DESIGN 3D</span><span>ELECTRONICS</span><span>CODE</span><span>SIMULATE</span>
          </div>
        </div>

        <DoomTeaser onOpenIntro={openIntro} />
      </section>

      <DoomAgentWorkspace />

      <section className="doom-environments" id="doom-environments" aria-labelledby="doom-environments-title">
        <div className="doom-section-heading"><div><p className="doom-eyebrow">ADVANCED PAGES / 03</p><h2 id="doom-environments-title">Des pages dédiées. Des limites explicites.</h2></div><span>UNREAL · GODOT · BLENDER <ArrowRight size={14} aria-hidden="true" /></span></div>
        <div className="doom-environment-grid">
          {ENGINE_CATALOG.map((engine, index) => {
            const Icon = ENVIRONMENT_ICONS[engine.id];
            return <Link to={engine.route} className="doom-environment-card" data-environment={engine.id} key={engine.id}>
              <div className="doom-environment-card-top"><span>0{index + 1}</span><Icon size={20} aria-hidden="true" /></div>
              <p className="doom-environment-tag">{engine.eyebrow}</p>
              <h3>{engine.name}</h3>
              <p className="doom-environment-description">{engine.description}</p>
              <dl className="doom-environment-meta"><div><dt>Exécution</dt><dd>{engine.mode}</dd></div><div><dt>Licence</dt><dd>{engine.license}</dd></div></dl>
              <span className="doom-environment-link">Ouvrir la page dédiée <ArrowRight size={14} aria-hidden="true" /></span>
            </Link>;
          })}
        </div>
        <p className="doom-environment-note">Les runtimes natifs ne sont pas simulés. Les exports et connexions externes restent à configurer.</p>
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
