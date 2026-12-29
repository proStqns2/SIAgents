import { ArrowRight, Play, Settings2 } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { toggleTheme } from '../../lib/theme';
import { useUiStore } from '../../store/ui-store';
import './robotics-intro.css';

// The design is owned by the connected Canva account and was located by title.
const CANVA_INTRO_URL = 'https://www.canva.com/design/DAHRVEBISKQ/view';

export function RoboticsIntro() {
  const theme = useUiStore((state) => state.theme);
  return <main className="robotics-intro">
    <header className="robotics-intro-header">
      <Link to="/" className="robotics-intro-brand" aria-label="NEXUS · retour au Hub">
        <img src="/robotics/robot-logo.png" width="42" height="42" alt="Logo Robot Lab" />
        <span><strong>NEXUS</strong><small>ROBOTICS / LAB</small></span>
      </Link>
      <div className="robotics-intro-actions">
        <button type="button" className="robotics-settings-button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Paramètres · activer le thème clair' : 'Paramètres · activer le thème sombre'} title="Paramètres d’affichage">
          <Settings2 size={18} aria-hidden="true" />
        </button>
        <Link to="/studio/robot-builder" className="robotics-enter-button"><Play size={14} fill="currentColor" aria-hidden="true" /> Entrer dans le Robot Lab <ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
    </header>

    <section className="robotics-intro-hero" aria-labelledby="robotics-title">
      <div className="robotics-intro-copy">
        <div className="robotics-intro-logo"><img src="/robotics/robot-logo.png" width="184" height="184" alt="Casque et engrenage Robot Lab" /></div>
        <p className="eyebrow"><span className="live-dot" /> DESIGN 3D · ELECTRONICS · CODE · SIMULATE</p>
        <h1 id="robotics-title">IRON <span>IRON</span></h1>
        <p className="robotics-intro-lead">Un atelier robotique complet pour dessiner la mécanique, câbler l’électronique, écrire le sketch et observer la physique en temps réel.</p>
        <div className="robotics-intro-ctas">
          <Link to="/studio/robot-builder" className="robotics-primary-cta">Ouvrir l’atelier <ArrowRight size={16} aria-hidden="true" /></Link>
          <a href={CANVA_INTRO_URL} target="_blank" rel="noreferrer" className="robotics-canva-link">Voir la vidéo Canva <ArrowRight size={14} aria-hidden="true" /></a>
        </div>
      </div>

      <a href={CANVA_INTRO_URL} target="_blank" rel="noreferrer" className="robotics-intro-video" aria-label="Ouvrir la vidéo Iron Iron sur Canva">
        <div className="robotics-video-poster">
          <img className="robotics-video-background" src="/robotics/robot-grid.png" width="1043" height="536" alt="" />
          <img className="robotics-video-logo" src="/robotics/robot-logo.png" width="116" height="116" alt="" />
          <span className="robotics-video-play"><Play size={24} fill="currentColor" aria-hidden="true" /></span>
          <span className="robotics-video-badge">CANVA / MP4</span>
        </div>
        <div className="robotics-video-caption"><div><p className="eyebrow">INTRO / CANVA</p><strong>Iron Iron</strong></div><span>Ouvrir la vidéo <ArrowRight size={15} aria-hidden="true" /></span></div>
      </a>
    </section>

    <footer className="robotics-intro-footer"><span>ROBOT LAB / PIPELINE COMPLET</span><span>Three.js · Rapier · Monaco · aucune exécution native Arduino</span></footer>
  </main>;
}
