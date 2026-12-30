import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useReducedMotion } from '@nexus-cad/motion';

const FILM_DURATION_LABEL = '42 S';
const END_CARD_LEAD_TIME = 2;

/**
 * Film vertical complet de la homepage. La lecture est volontairement locale :
 * aucune vidéo distante n'est chargée et le logo de fin est une image réelle.
 */
export function HomeFilm() {
  const reducedMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const interactedRef = useRef(false);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [showEndLogo, setShowEndLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setTimeout(() => {
      const video = videoRef.current;
      if (!video || interactedRef.current) return;
      video.muted = true;
      void video.play().catch(() => {
        // Un navigateur peut refuser l'autoplay ; le bouton de lecture reste disponible.
      });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [reducedMotion]);

  const updateEndCard = (time: number, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setShowEndLogo(time >= Math.max(0, duration - END_CARD_LEAD_TIME));
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    interactedRef.current = true;
    setError(null);
    if (video.paused) {
      if (ended || (Number.isFinite(video.duration) && video.currentTime >= video.duration - 0.1)) {
        video.currentTime = 0;
        setEnded(false);
        setShowEndLogo(false);
      }
      try {
        await video.play();
      } catch {
        setError('La lecture a été bloquée. Utilisez les contrôles du lecteur.');
      }
    } else {
      video.pause();
    }
  };

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
  };

  return <div className="hub-film" aria-label="Introduction cinematic SI Agents">
    <div className="hub-film-heading"><span><i aria-hidden="true" /> DOOM SOLUTIONS / COMPLET</span><span>{FILM_DURATION_LABEL} · VERTICAL</span></div>
    <div className="hub-film-frame">
      <video
        ref={videoRef}
        className="hub-film-video"
        src="/home/doom-solutions-2222.mp4"
        poster="/home/doom-solutions-2222.webp"
        preload="metadata"
        playsInline
        muted={muted}
        aria-label="Film complet Doom Solutions avec musique"
        onPlay={(event) => {
          setPlaying(true);
          setEnded(false);
          updateEndCard(event.currentTarget.currentTime, event.currentTarget.duration);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setEnded(true);
          setShowEndLogo(true);
        }}
        onTimeUpdate={(event) => updateEndCard(event.currentTarget.currentTime, event.currentTarget.duration)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        onError={() => setError('La vidéo locale est momentanément indisponible.')}
      >
        Votre navigateur ne prend pas en charge la lecture MP4.
      </video>
      <div className="hub-film-topline" aria-hidden="true"><span>DOOM SOLUTIONS</span><span>MP4 · STÉRÉO</span></div>
      {showEndLogo && <div className="hub-film-end-logo" role="status">
        <img src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
        <span>SI AGENTS · CINEMATICS INDUSTRIES</span>
      </div>}
    </div>
    <div className="hub-film-toolbar">
      <div><strong>Le laboratoire entre en scène.</strong><span>Le film complet, puis vos ateliers.</span></div>
      <div className="hub-film-actions">
        <button type="button" onClick={() => void togglePlayback()} aria-label={playing ? 'Mettre le film en pause' : 'Lancer le film'}>{playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{playing ? 'Pause' : 'Lecture'}</button>
        <button type="button" onClick={toggleSound} aria-label={muted ? 'Activer le son' : 'Couper le son'}>{muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}{muted ? 'Son' : 'Muet'}</button>
      </div>
    </div>
    {error && <p className="hub-film-error" role="alert">{error}</p>}
  </div>;
}
