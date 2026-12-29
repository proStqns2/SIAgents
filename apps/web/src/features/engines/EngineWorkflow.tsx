import { useRef, type KeyboardEvent } from 'react';
import { ArrowRight, ExternalLink, FolderOpen, Play, Search } from '@nexus-cad/icons';
import type { EngineId } from './catalog';
import { engineWorkflow, type EngineWorkspaceView } from './engine-workflow';

const VIEWS: readonly { id: EngineWorkspaceView; label: string }[] = [
  { id: 'project', label: 'Projet' },
  { id: 'atelier', label: 'Scène / Atelier' },
  { id: 'guide', label: 'Guide vidéo' },
];

interface EngineWorkspaceTabsProps { engine: EngineId; active: EngineWorkspaceView; onChange: (view: EngineWorkspaceView) => void }

/** Shared navigation keeps the project → scene → reference path identical. */
export function EngineWorkspaceTabs({ engine, active, onChange }: EngineWorkspaceTabsProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % VIEWS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + VIEWS.length) % VIEWS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = VIEWS.length - 1;
    else return;
    event.preventDefault();
    onChange(VIEWS[next]?.id ?? 'project');
    buttons.current[next]?.focus();
  };
  return <div className="engine-workspace-tabs" role="tablist" aria-label={`Parcours ${engine}`}>
    {VIEWS.map((view, index) => <button key={view.id} ref={(element) => { buttons.current[index] = element; }} type="button" role="tab" aria-selected={active === view.id} tabIndex={active === view.id ? 0 : -1} onClick={() => onChange(view.id)} onKeyDown={(event) => onKeyDown(event, index)}>{view.label}</button>)}
  </div>;
}

interface EngineReferenceGuideProps { engine: EngineId; onOpenProject: () => void; onOpenAtelier: () => void }

export function EngineReferenceGuide({ engine, onOpenProject, onOpenAtelier }: EngineReferenceGuideProps) {
  const workflow = engineWorkflow(engine);
  return <section className="engine-reference-guide" aria-labelledby={`guide-title-${engine}`}>
    <div className="engine-guide-heading">
      <div><p className="eyebrow">REFERENCE / VIDEO-GUIDED WORKFLOW</p><h2 id={`guide-title-${engine}`}>Du projet à l’export, sans raccourci.</h2><p>Ce guide suit les étapes montrées dans la vidéo. Les actions locales et les runtimes réels restent clairement distincts.</p></div>
      <a className="engine-button engine-button-secondary" href={workflow.videoUrl} target="_blank" rel="noreferrer"><Play size={14} />Voir la vidéo <ExternalLink size={12} /></a>
    </div>
    <div className="engine-guide-video">
      <span className="engine-guide-video-icon"><Search size={22} /></span>
      <div><span>{workflow.videoDuration} · RÉFÉRENCE YouTube</span><strong>{workflow.videoTitle}</strong><p>Ouvrez la vidéo dans un nouvel onglet pour suivre les gestes natifs du moteur.</p></div>
      <a href={workflow.videoUrl} target="_blank" rel="noreferrer" aria-label={`Regarder ${workflow.videoTitle}`}><ExternalLink size={16} /></a>
    </div>
    <ol className="engine-guide-steps">
      {workflow.steps.map((step, index) => <li key={step.id}>
        <span className="engine-guide-step-number">{String(index + 1).padStart(2, '0')}</span>
        <div className="engine-guide-step-copy"><p className="eyebrow">{step.label}</p><h3>{step.title}</h3><p>{step.description}</p><div className="engine-guide-step-meta"><span><FolderOpen size={12} />{step.local}</span><span><Play size={12} />{step.runtime}</span></div></div>
        <button type="button" className="engine-button engine-button-ghost" onClick={step.target === 'project' ? onOpenProject : onOpenAtelier}>{step.target === 'project' ? 'Ouvrir le projet' : 'Ouvrir l’atelier'}<ArrowRight size={13} /></button>
      </li>)}
    </ol>
    <div className="engine-guide-footer"><span>Projet → Scène → Exécution → Inspection → Export</span><span>Aucun runtime natif n’est simulé.</span></div>
  </section>;
}
