import { useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useReducedMotion } from '@nexus-cad/motion';

export function HomeFilm() {
  const reducedMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    if (video.paused) {
      try {
        await video.play();
      } catch {
        setError('La lecture a été bloquée. Utilisez les contrôles du lecteur.');
      }
    } else {
      video.pause();
    }
  };

  const toggleSound = async () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    if (video.paused) {
      try { await video.play(); } catch { setError('Activez la lecture pour entendre le son.'); }
    }
  };

  return <div className="hub-hero-visual hub-film">
    <div className="hub-film-frame">
      <video
        ref={videoRef}
        className="hub-film-video"
        src="/home/doom-solutions-2222.mp4"
        poster="/home/doom-solutions-2222.webp"
        preload="metadata"
        playsInline
        loop
        muted={muted}
        autoPlay={!reducedMotion}
        controls
        aria-label="Film Doom Solutions — vidéo 2222 avec musique"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        onError={() => setError('La vidéo locale est momentanément indisponible.')}
      >
        Votre navigateur ne prend pas en charge la lecture MP4.
      </video>
      <div className="hub-film-topline"><span>DOOM SOLUTIONS / FILM 01</span><span>42 S · MP4</span></div>
      {!playing && <button type="button" className="hub-film-play" onClick={() => void togglePlayback()} aria-label="Lancer le film Doom Solutions"><Play size={22} fill="currentColor" /><span>Regarder le film</span></button>}
    </div>
    <div className="hub-film-toolbar">
      <div><strong>Doom Solutions</strong><span>Film vertical · son stéréo</span></div>
      <div className="hub-film-actions">
        <button type="button" onClick={() => void togglePlayback()} aria-label={playing ? 'Mettre le film en pause' : 'Lancer le film'}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? 'Pause' : 'Lecture'}</button>
        <button type="button" onClick={() => void toggleSound()} aria-label={muted ? 'Activer le son' : 'Couper le son'}>{muted ? <VolumeX size={14} /> : <Volume2 size={14} />}{muted ? 'Activer le son' : 'Couper le son'}</button>
      </div>
    </div>
    {error && <p className="hub-film-error" role="alert">{error}</p>}
  </div>;
}
