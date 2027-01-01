import { useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArenaHealthSchema } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';
import { useUiStore } from '../store/ui-store';
import { downloadDocument, readDocumentFile, saveDocumentLocally } from '../lib/persistence';
import { isLightTheme, themeToggleLabel, toggleTheme } from '../lib/theme';
import { Moon, Sun } from '@nexus-cad/icons';
import { SiteIcon } from './SiteIcon';
import { AccountButton } from './AccountButton';

const LABS = [
  { id: 'general', label: 'Général · 2D', to: '/studio/cad-2d' as const },
  { id: 'mechanical', label: 'Mécanique · CAO', to: '/studio/engineering' as const, domain: 'mechanical' as const },
  { id: 'mechanics-lab', label: 'Mécanique Lab', to: '/studio/mechanics-lab' as const },
  { id: 'electronics', label: 'Électronique', to: '/studio/engineering' as const, domain: 'electronics' as const },
  { id: 'aerospace', label: 'Aérospatiale · multi', to: '/studio/engineering' as const, domain: 'multi' as const },
  { id: 'generative', label: '3D générative', to: '/studio/engineering' as const, domain: 'cad3d' as const },
];

export function TopBar() {
  const document = useDocumentStore((state) => state.document);
  const replaceDocument = useDocumentStore((state) => state.replaceDocument);
  const theme = useUiStore((state) => state.theme);
  const setCommandPaletteOpen = useUiStore((state) => state.setCommandPaletteOpen);
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lab, setLab] = useState('general');

  const openLocal = async (file: File | undefined) => {
    if (!file) return;
    const result = await readDocumentFile(file);
    if (result.document && replaceDocument(result.document)) setNotice(result.message);
    else setNotice(result.message);
  };

  const save = () => {
    const local = saveDocumentLocally(document);
    const download = downloadDocument(document);
    setNotice(`${local.message} ${download.message}`);
  };

  const checkAiHealth = async () => {
    try {
      const response = await fetch('/api/ai/health', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = ArenaHealthSchema.safeParse(await response.json());
      if (!parsed.success) {
        setNotice('Réponse Arena Health invalide — contrat Zod refusé.');
        return;
      }
      const health = parsed.data;
      setNotice(health.reachable
        ? `Arena AI accessible${health.model ? ` · ${health.model}` : ''} · ${health.latencyMs ?? 0} ms.`
        : `Arena AI non accessible : ${health.error ?? 'état inconnu'}.`);
    } catch (error) {
      setNotice(`AI Health inaccessible : ${error instanceof Error ? error.message : 'erreur réseau'}.`);
    }
  };

  return (
    <header className="top-bar">
      <Link to="/hub" className="top-brand" aria-label="SI Agents · retour au Hub">
        <img className="top-brand-logo" src="/home/ryad-industries.webp" width="1600" height="206" alt="RYAD INDUSTRIES" />
        <span><strong>SI AGENTS</strong><small>CINEMATICS INDUSTRIES</small></span>
      </Link>
      <div className="breadcrumb" aria-label="Fil d’Ariane">
        <span>Workspace</span><b>›</b><span>Project</span><b>›</b><strong>{document.meta.name}</strong>
      </div>
      <label className="lab-selector">
        <span className="sr-only">Laboratoire actif</span>
        <select value={lab} onChange={(event) => {
          const nextLab = event.target.value;
          setLab(nextLab);
          const selected = LABS.find((item) => item.id === nextLab);
          if (!selected) return;
          if (selected.to === '/studio/cad-2d' || selected.to === '/studio/mechanics-lab') void navigate({ to: selected.to });
          else void navigate({ to: selected.to, search: { domain: 'domain' in selected ? selected.domain : 'cad3d' } });
        }}>
          {LABS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <div className="top-actions">
        <input ref={fileInput} className="sr-only" type="file" accept=".json,application/json" onChange={(event) => {
          void openLocal(event.target.files?.[0]);
          event.target.value = '';
        }} />
        <div className="top-action-group top-action-files">
          <button type="button" onClick={() => fileInput.current?.click()} title="Ouvrir un document local">Open</button>
          <button type="button" className="primary-action" onClick={save} title="Sauvegarder et télécharger le document">Save</button>
        </div>
        <div className="top-action-group top-action-workspaces">
          <Link to="/studio/engineering" className="atelier-link"><SiteIcon name="cad-3d" size={15} /> Atelier 3D</Link>
          <Link to="/workflow" className="atelier-link"><SiteIcon name="workflow" size={15} /> Workflow</Link>
          <Link to="/robotics" className="atelier-link robotics-top-link" title="Ouvrir Doom Solutions"><SiteIcon name="robot-logo" size={18} /> Doom</Link>
        </div>
        <div className="top-action-group top-action-utilities">
          <button type="button" onClick={() => void checkAiHealth()} title="Tester la connexion Arena AI">Arena AI</button>
          <button type="button" className="icon-action" data-guide-id="command-palette" onClick={() => setCommandPaletteOpen(true)} title="Palette de commandes — Ctrl+K" aria-label="Ouvrir la palette de commandes">⌘K</button>
          <button type="button" className="icon-action" onClick={toggleTheme} title={themeToggleLabel(theme)} aria-label={themeToggleLabel(theme)}>
            {isLightTheme(theme) ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
          </button>
          <Link to="/settings" className="atelier-link settings-top-link" title="Ouvrir les Paramètres"><SiteIcon name="settings" size={16} /><span>Paramètres</span></Link>
          <AccountButton compact />
        </div>
      </div>
      {notice && <div className="top-notice" role="status">{notice}</div>}
    </header>
  );
}
