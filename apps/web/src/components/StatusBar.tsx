import { useEffect, useState } from 'react';
import { VersionSchema, formatSI, type Version } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';
import { useUiStore, type StatusToggle } from '../store/ui-store';
import { SyncStatusBadge } from './SyncStatus';

const TOGGLES: Array<{ id: StatusToggle; label: string }> = [
  { id: 'osnap', label: 'OSNAP' },
  { id: 'otrack', label: 'OTRACK' },
  { id: 'ortho', label: 'ORTHO' },
  { id: 'polar', label: 'POLAR' },
  { id: 'grid', label: 'GRID' },
  { id: 'snap', label: 'SNAP' },
];

export function StatusBar() {
  const cursor = useUiStore((state) => state.cursor);
  const status = useUiStore((state) => state.status);
  const toggleStatus = useUiStore((state) => state.toggleStatus);
  const document = useDocumentStore((state) => state.document);
  const lastError = useDocumentStore((state) => state.lastError);
  const [version, setVersion] = useState<Version | null>(null);
  const [versionError, setVersionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadVersion = async () => {
      try {
        const response = await fetch('/api/version', { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const parsed = VersionSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error('Contrat de version invalide');
        if (active) {
          setVersion(parsed.data);
          setVersionError(null);
        }
      } catch (error) {
        if (active) {
          setVersion(null);
          setVersionError(error instanceof Error ? error.message : 'Version indisponible');
        }
      }
    };
    void loadVersion();
    return () => {
      active = false;
    };
  }, []);

  return (
    <footer className="status-bar">
      <div className="coordinates" aria-label="Coordonnées du curseur">
        <span>X <strong>{formatSI(cursor.x, document.meta.precision)}</strong></span>
        <span>Y <strong>{formatSI(cursor.y, document.meta.precision)}</strong></span>
        <span>Z <strong>{formatSI(0, document.meta.precision)}</strong></span>
        <span className="units">{document.units}</span>
      </div>
      <div className="status-toggles">
        {TOGGLES.map((toggle) => (
          <button
            key={toggle.id}
            type="button"
            className={`status-toggle ${status[toggle.id] ? 'active' : ''}`}
            onClick={() => toggleStatus(toggle.id)}
            title={toggle.label}
            aria-pressed={status[toggle.id]}
          >
            {toggle.label}
          </button>
        ))}
      </div>
      <div className={`status-message ${lastError ? 'error' : ''}`} role={lastError ? 'alert' : 'status'}>
        {lastError ?? `${document.entities.length} entité(s) · révision ${document.revision}`}
      </div>
      <SyncStatusBadge />
      <span
        className="build-indicator"
        data-verified={version ? 'true' : 'false'}
        title={versionError ?? (version ? `Branche ${version.branch} · ${version.date}` : 'Version non vérifiée')}
      >
        build {version?.build ?? 'Non vérifié'}
      </span>
    </footer>
  );
}
