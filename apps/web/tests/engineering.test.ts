import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CadDocumentSchema, createDefaultDocument, type EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import { diffBlueprints } from '../src/features/engineering/blueprint-diff';
import { useEngineeringStore } from '../src/features/engineering/engineering-store';
import { requestEngineeringBlueprint } from '../src/features/engineering/api';
import { useDocumentStore } from '../src/store/document-store';

function blueprint(title = 'Fixture HITL'): EngineeringBlueprint {
  return {
    schemaVersion: 'nexus.engineering-blueprint/v1',
    domain: 'cad3d',
    title,
    units: 'mm',
    assumptions: [],
    cad3d: {
      codeLang: 'jscad',
      sourceCode: 'function main(params) { return null; }',
      parameters: [],
      material: { albedo: '#ffffff', metalness: 0, roughness: 1, density: 1 },
    },
  };
}

beforeEach(() => {
  useDocumentStore.getState().replaceDocument(createDefaultDocument());
  vi.unstubAllGlobals();
});

describe('HITL engineering', () => {
  it('calcule un diff structuré sans muter le modèle', () => {
    const before = blueprint();
    const after = { ...blueprint('Après'), assumptions: ['Cote à confirmer'] };
    const entries = diffBlueprints(before, after);
    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'title', before: 'Fixture HITL', after: 'Après' }),
      expect.objectContaining({ path: 'assumptions.0', kind: 'added' }),
    ]));
    expect(useEngineeringStore.getState().active).toBeNull();
  });

  it('accepte seulement un blueprint Zod valide et conserve undo/redo', () => {
    const store = useEngineeringStore.getState();
    expect(store.accept(blueprint('Un'))).toBe(true);
    expect(store.accept({ ...blueprint('Invalide'), title: '' })).toBe(false);
    expect(useEngineeringStore.getState().active?.title).toBe('Un');
    expect(useEngineeringStore.getState().accept(blueprint('Deux'))).toBe(true);
    expect(useDocumentStore.getState().document.engineeringBlueprint?.title).toBe('Deux');
    const restored = CadDocumentSchema.parse(JSON.parse(JSON.stringify(useDocumentStore.getState().document)) as unknown);
    expect(restored.engineeringBlueprint?.title).toBe('Deux');
    useEngineeringStore.getState().undo();
    expect(useEngineeringStore.getState().active?.title).toBe('Un');
    expect(useDocumentStore.getState().document.engineeringBlueprint?.title).toBe('Un');
    useEngineeringStore.getState().redo();
    expect(useEngineeringStore.getState().active?.title).toBe('Deux');
    expect(useDocumentStore.getState().document.engineeringBlueprint?.title).toBe('Deux');
  });

  it('envoie le domaine et l’image Base64 au serveur relatif', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
      modelUsed: 'test-model', latencyMs: 1, blueprint: blueprint(),
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await requestEngineeringBlueprint({ prompt: 'Une pièce', domain: 'cad3d', imageBase64: 'AA==', imageMimeType: 'image/png' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(init?.body)).toContain('"domain":"cad3d"');
    expect(String(init?.body)).toContain('"imageBase64":"AA=="');
    expect(String(url)).toBe('/api/ai/generate-engineering');
  });

  it('affiche les détails HTTP avec ligne et colonne', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: { code: 'ENGINEERING_JSON_INVALID', message: 'JSON invalide', details: { issues: [{ path: 'json', message: 'attendu', line: 2, column: 4 }] } },
    }), { status: 422, headers: { 'Content-Type': 'application/json' } })));
    await expect(requestEngineeringBlueprint({ prompt: 'Pièce', domain: 'cad3d' })).rejects.toThrow(/ligne 2, colonne 4/);
  });

  it('remonte une erreur API sans fallback', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: { code: 'ARENA_KEY_MISSING', message: 'Clé absente' },
    }), { status: 401, headers: { 'Content-Type': 'application/json' } })));
    await expect(requestEngineeringBlueprint({ prompt: 'Pièce', domain: 'cad3d' })).rejects.toThrow(/ARENA_KEY_MISSING/);
  });
});
