import { CadDocumentSchema, type CadDocument } from '@nexus-cad/unified-kernel';

export const DOCUMENT_STORAGE_KEY = 'nexus-cad.document.v1';

export interface PersistenceResult {
  ok: boolean;
  message: string;
  document?: CadDocument;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Erreur inconnue';
}

export function saveDocumentLocally(document: CadDocument): PersistenceResult {
  try {
    window.localStorage.setItem(DOCUMENT_STORAGE_KEY, JSON.stringify(document));
    return { ok: true, message: 'Document enregistré dans ce navigateur.' };
  } catch (error) {
    return { ok: false, message: `Sauvegarde locale impossible : ${errorMessage(error)}` };
  }
}

export function downloadDocument(document: CadDocument): PersistenceResult {
  try {
    const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = `${document.meta.name.replace(/[^a-zA-Z0-9_.-]/g, '_')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    return { ok: true, message: 'Fichier JSON téléchargé.' };
  } catch (error) {
    return { ok: false, message: `Téléchargement impossible : ${errorMessage(error)}` };
  }
}

export async function readDocumentFile(file: File): Promise<PersistenceResult> {
  try {
    const parsed: unknown = JSON.parse(await file.text());
    const validated = CadDocumentSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        ok: false,
        message: `Document JSON invalide : ${validated.error.issues[0]?.message ?? 'schéma refusé'}`,
      };
    }
    return { ok: true, message: `Document « ${validated.data.meta.name} » lu.`, document: validated.data };
  } catch (error) {
    return { ok: false, message: `Lecture du fichier impossible : ${errorMessage(error)}` };
  }
}
