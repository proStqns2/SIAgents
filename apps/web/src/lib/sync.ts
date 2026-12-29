import { CadDocumentSchema } from '@nexus-cad/unified-kernel';
import { createHttpSyncTransport, SyncEngine } from '@nexus-cad/sync';
import { useDocumentStore } from '../store/document-store';

const PROJECT_KEY = 'nexus-cad.local-project.v1';
const MEMBER_KEY = 'nexus-cad.local-member.v1';

export const SUPABASE_SYNC_ENABLED = import.meta.env.VITE_SUPABASE_SYNC_ENABLED === 'true';

function localId(key: string): string {
  try {
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    // Sans stockage persistant, l’identifiant reste local à cette session.
    return crypto.randomUUID();
  }
}

const projectId = SUPABASE_SYNC_ENABLED && import.meta.env.VITE_SUPABASE_PROJECT_ID
  ? import.meta.env.VITE_SUPABASE_PROJECT_ID
  : localId(PROJECT_KEY);
const memberId = localId(MEMBER_KEY);

export const syncEngine = new SyncEngine({
  projectId,
  memberId,
  transport: createHttpSyncTransport(),
  // Tant que le backend et l’authentification ne sont pas explicitement
  // configurés, les actions restent locales et ne sont jamais prétendues syncées.
  isOnline: () => SUPABASE_SYNC_ENABLED && navigator.onLine,
});

useDocumentStore.subscribe((state, previous) => {
  if (state.document === previous.document || state.document.revision <= previous.document.revision) return;
  const snapshot = CadDocumentSchema.parse(state.document);
  void syncEngine.enqueue({
    baseRevision: previous.document.revision,
    revision: state.document.revision,
    kind: 'snapshot.replace',
    snapshot,
    // Les commits discrets ne sont pas coalescés avec le geste suivant.
    coalesce: false,
  });
});
