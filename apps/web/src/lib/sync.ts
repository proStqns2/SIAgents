import { CadDocumentSchema } from '@nexus-cad/unified-kernel';
import { SyncEngine } from '@nexus-cad/sync';
import { useDocumentStore } from '../store/document-store';

const PROJECT_KEY = 'nexus-cad.local-project.v1';
const MEMBER_KEY = 'nexus-cad.local-member.v1';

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

const projectId = localId(PROJECT_KEY);
const memberId = localId(MEMBER_KEY);

export const syncEngine = new SyncEngine({
  projectId,
  memberId,
  // La version courante est local-first : ne jamais envoyer de snapshot à un
  // backend dont le schéma et l’identité du membre ne sont pas alignés.
  transport: {
    push: async () => {
      throw new Error('La synchronisation distante est désactivée dans cette version.');
    },
  },
  isOnline: () => false,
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
