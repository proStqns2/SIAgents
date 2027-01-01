import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Check, ExternalLink } from '@nexus-cad/icons';
import type { EngineDefinition } from './catalog';
import './engines.css';

export function EnginePageHeader({ engine, children }: {
  engine: EngineDefinition;
  children?: ReactNode;
}) {
  return (
    <header className="engine-page-header">
      <div className="engine-page-heading">
        <div className="engine-navigation-links">
          <Link to="/engines" className="engine-back-link"><ArrowLeft size={14} /> Tous les moteurs</Link>
          <Link to="/robotics" className="engine-back-link">Doom Solutions</Link>
        </div>
        <p className="eyebrow">{engine.eyebrow}</p>
        <h1>{engine.name}</h1>
        <p>{engine.description}</p>
      </div>
      <div className="engine-page-actions">
        <a href={engine.repository} target="_blank" rel="noreferrer" className="engine-source-link">
          Source GitHub <ExternalLink size={14} />
        </a>
        {children}
      </div>
    </header>
  );
}

export function EngineStatus({ tone = 'neutral', children }: {
  tone?: 'neutral' | 'success' | 'warning' | 'error';
  children: ReactNode;
}) {
  return <span className={`engine-status engine-status-${tone}`}><span className="engine-status-dot" />{children}</span>;
}

export function CommandBlock({ command, label = 'Commandes' }: { command: string; label?: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1600);
    } catch {
      setCopyState('error');
    }
  };
  return (
    <div className="engine-command-block">
      <div className="engine-command-heading"><span>{label}</span><button type="button" onClick={() => void copy()}>{copyState === 'copied' ? <Check size={13} /> : null}{copyState === 'copied' ? 'Copié' : copyState === 'error' ? 'Copie indisponible' : 'Copier'}</button></div>
      <pre><code>{command}</code></pre>
    </div>
  );
}

export function EngineSourceMeta({ engine }: { engine: EngineDefinition }) {
  return (
    <div className="engine-source-meta">
      <div><span>Dépôt</span><a href={engine.repository} target="_blank" rel="noreferrer">{engine.repository.replace('https://github.com/', '')}<ArrowRight size={12} /></a></div>
      <div><span>Licence</span><a href={engine.licenseUrl} target="_blank" rel="noreferrer">{engine.license}</a></div>
      <div><span>Exécution</span><strong>{engine.mode}</strong></div>
    </div>
  );
}
