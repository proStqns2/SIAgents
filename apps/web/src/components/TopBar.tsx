import { useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArenaHealthSchema } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';
import { useUiStore } from '../store/ui-store';
import { downloadDocument, readDocumentFile, saveDocumentLocally } from '../lib/persistence';
import { toggleTheme } from '../lib/theme';
import { Moon, Sun } from '@nexus-cad/icons';
import { SiteIcon } from './SiteIcon';

const LABS = [
  { id: 'general', label: 'Général · 2D', available: true },
  { id: 'mechanical', label: 'Mécanique · Bientôt', available: false },
  { id: 'electronics', label: 'Électronique · Bientôt', available: false },
  { id: 'aerospace', label: 'Aérospatiale · Bientôt', available: false },
  { id: 'generative', label: '3D générative · Bientôt', available: false },
];

export function TopBar() {
  const document = useDocumentStore((state) => state.document);
  const replaceDocument = useDocumentStore((state) => state.replaceDocument);
  const theme = useUiStore((state) => state.theme);
  const setCommandPaletteOpen = useUiStore((state) => state.setCommandPaletteOpen);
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
      <Link to="/" className="top-brand" aria-label="NEXUS · retour au Hub">
        <img className="brand-mark" src="/assets/theme/logo-mark.svg" width="31" height="31" alt="" />
        <span><strong>NEXUS</strong><small>OBSIDIAN</small></span>
      </Link>
      <div className="breadcrumb" aria-label="Fil d’Ariane">
        <span>Workspace</span><b>›</b><span>Project</span><b>›</b><strong>{document.meta.name}</strong>
      </div>
      <label className="lab-selector">
        <span className="sr-only">Laboratoire actif</span>
        <select value={lab} onChange={(event) => setLab(event.target.value)}>
          {LABS.map((item) => (
            <option key={item.id} value={item.id} disabled={!item.available}>{item.label}</option>
          ))}
        </select>
      </label>
      <div className="top-actions">
        <input
          ref={fileInput}
          className="sr-only"
          type="file"
          accept=".json,application/json"
          onChange={(event) => {
            void openLocal(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <button type="button" onClick={() => fileInput.current?.click()}>Open Local</button>
        <button type="button" disabled title="Partage collaboratif — Bientôt">
          Share <span className="soon-badge">Bientôt</span>
        </button>
        <button type="button" className="primary-action" onClick={save}>Save</button>
        <Link to="/studio/engineering" className="atelier-link"><SiteIcon name="cad-3d" size={15} /> Atelier 3D</Link>
        <Link to="/workflow" className="atelier-link"><SiteIcon name="workflow" size={15} /> Workflow</Link>
        <button type="button" onClick={() => void checkAiHealth()}>Arena AI</button>
        <button
          type="button"
          className="icon-action"
          data-guide-id="command-palette"
          onClick={() => setCommandPaletteOpen(true)}
          title="Palette de commandes — Ctrl+K"
          aria-label="Ouvrir la palette de commandes"
        >
          ⌘K
        </button>
        <Link to="/robotics" className="atelier-link robotics-top-link" title="Introduction Robot Lab"><SiteIcon name="robot-logo" size={18} /> Robot Lab</Link>
        <button
          type="button"
          className="icon-action"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Activer le thème Blueprint' : 'Activer le thème Obsidian'}
          aria-label={theme === 'dark' ? 'Activer le thème Blueprint' : 'Activer le thème Obsidian'}
        >
          {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
        </button>
        <button type="button" disabled title="Profil et authentification — Bientôt">
          <SiteIcon name="profile" size={18} /> <span className="soon-badge">Bientôt</span>
        </button>
      </div>
      {notice && <div className="top-notice" role="status">{notice}</div>}
    </header>
  );
}
