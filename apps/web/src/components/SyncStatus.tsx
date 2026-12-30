import { useEffect, useState } from 'react';
import type { SyncStatus as SyncStatusValue } from '@nexus-cad/sync';
import { syncEngine } from '../lib/sync';
import { SUPABASE_CONFIGURED } from '../lib/auth';

export function useSyncStatus(): SyncStatusValue {
  const [status, setStatus] = useState<SyncStatusValue>(() => syncEngine.getStatus());
  useEffect(() => syncEngine.subscribe(setStatus), []);
  useEffect(() => {
    void syncEngine.start();
  }, []);
  return status;
}

export function SyncStatusBadge({ compact = false }: { compact?: boolean }) {
  const status = useSyncStatus();
  const localLabel = SUPABASE_CONFIGURED ? 'Local · synchronisation distante désactivée' : 'Local · Supabase non configuré';
  const label = compact ? 'Local' : localLabel;
  const detail = status.error ?? `${localLabel} · ${status.pendingCount} snapshot(s) local(s)`;
  return (
    <span className="sync-status" data-state={status.state} role="status" title={detail}>
      <span className="sync-status-dot" aria-hidden="true" />
      <span>{label}</span>
      {status.pendingCount > 0 && <span className="sync-status-count">{status.pendingCount}</span>}
    </span>
  );
}
