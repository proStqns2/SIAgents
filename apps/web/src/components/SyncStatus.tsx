import { useEffect, useState } from 'react';
import type { SyncStatus as SyncStatusValue } from '@nexus-cad/sync';
import { SUPABASE_SYNC_ENABLED, syncEngine } from '../lib/sync';

export function useSyncStatus(): SyncStatusValue {
  const [status, setStatus] = useState<SyncStatusValue>(() => syncEngine.getStatus());
  useEffect(() => syncEngine.subscribe(setStatus), []);
  useEffect(() => {
    void syncEngine.start();
    if (!SUPABASE_SYNC_ENABLED) return;
    const update = () => syncEngine.setOnline(navigator.onLine);
    const pointerUp = () => { void syncEngine.flush(); };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    window.addEventListener('pointerup', pointerUp);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      window.removeEventListener('pointerup', pointerUp);
    };
  }, []);
  return status;
}

export function SyncStatusBadge() {
  const status = useSyncStatus();
  const localLabel = 'Local · Supabase non configuré';
  const remoteLabels: Record<SyncStatusValue['state'], string> = {
    idle: 'Prêt à synchroniser',
    offline: 'Hors-ligne · file locale',
    pending: `${status.pendingCount} operation(s) en attente`,
    syncing: 'Synchronisation…',
    synced: 'Synchronisé',
    error: 'Synchronisation en erreur',
  };
  const label = SUPABASE_SYNC_ENABLED ? remoteLabels[status.state] : localLabel;
  const detail = status.error ?? (SUPABASE_SYNC_ENABLED ? `${status.pendingCount} en file · ${status.storage}` : `${status.pendingCount} snapshot(s) local(s)`);
  return (
    <span className="sync-status" data-state={status.state} role="status" title={detail}>
      <span className="sync-status-dot" aria-hidden="true" />
      <span>{label}</span>
      {status.pendingCount > 0 && <span className="sync-status-count">{status.pendingCount}</span>}
    </span>
  );
}
