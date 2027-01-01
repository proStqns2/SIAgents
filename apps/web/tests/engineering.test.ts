import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CadDocumentSchema, createDefaultDocument, type EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import { diffBlueprints } from '../src/features/engineering/blueprint-diff';
import { useEngineeringStore } from '../src/features/engineering/engineering-store';
import { createGenerationJob, requestEngineeringArtifacts, requestEngineeringBlueprint, subscribeGenerationJob } from '../src/features/engineering/api';
import type { JobAccepted, JobResult, JobStatusResponse } from '@nexus-cad/unified-kernel';
import { artifactBytes } from '../src/features/engineering/ArtifactDownloads';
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

const acceptedJob: JobAccepted = {
  jobId: 'job-test', status: 'queued', streamUrl: '/api/jobs/job-test/stream',
  statusUrl: '/api/jobs/job-test', queueBackend: 'memory-local', persistent: false,
};

const successfulJobResult: JobResult = {
  schemaVersion: 'siagents.job/v1', jobId: 'job-test', status: 'succeeded', domain: 'cad3d', engine: 'jscad',
  sourceCode: '', artifacts: [], logs: [],
  metrics: { triangles: 0, boundingBoxMm: null, volumeMm3: null, manifold: null, repairAttempts: 0, durationMs: 1, cacheHit: false },
};

function jobStatus(status: JobStatusResponse['status']): JobStatusResponse {
  return {
    jobId: 'job-test', status, queueBackend: 'memory-local', persistent: false,
    ...(status === 'succeeded' ? { result: successfulJobResult } : {}),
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

  it('demande les artefacts sur une URL relative après confirmation HITL', async () => {
    const artifactResult = {
      schemaVersion: 'nexus.engineering-artifacts/v1',
      blueprintDigest: 'a'.repeat(64),
      artifacts: [{ format: 'stl', mimeType: 'model/stl', dataBase64: 'AA==', byteSize: 1, sha256: 'b'.repeat(64) }],
      triangleCount: 12,
      bounds: null,
      parameters: {},
      hitl: { required: true, status: 'accepted' },
    } as const;
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(artifactResult), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestEngineeringArtifacts({ blueprint: blueprint(), formats: ['stl'] })).resolves.toEqual(artifactResult);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('/api/engineering/artifacts');
    expect(JSON.parse(String(init?.body))).toMatchObject({ hitlConfirmed: true, formats: ['stl'] });
  });

  it('décode les octets Base64 des fichiers avant téléchargement', () => {
    expect([...artifactBytes({ dataBase64: 'AAEC/f7/' })]).toEqual([0, 1, 2, 253, 254, 255]);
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

  it('crée un job avec une URL relative et valide sa réponse Zod', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(acceptedJob), {
      status: 202, headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(createGenerationJob({ prompt: 'Plaque', domain: 'cad3d' })).resolves.toEqual(acceptedJob);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/jobs/generate');
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({ prompt: 'Plaque', domain: 'cad3d' });
  });

  it('consomme les événements SSE jusqu’au résultat terminal et ferme la source', () => {
    const listeners = new Map<string, (event: MessageEvent) => void>();
    const close = vi.fn();
    class MockEventSource {
      onerror: (() => void) | null = null;
      constructor(public readonly url: string) {}
      addEventListener(event: string, listener: (event: MessageEvent) => void): void { listeners.set(event, listener); }
      close(): void { close(); }
      emit(event: string, value: unknown): void {
        listeners.get(event)?.({ data: JSON.stringify(value) } as MessageEvent);
      }
    }
    vi.stubGlobal('EventSource', MockEventSource);
    const statuses: JobStatusResponse[] = [];
    const errors: Error[] = [];
    subscribeGenerationJob(acceptedJob, (status) => statuses.push(status), (error) => errors.push(error));
    expect(listeners.has('status')).toBe(true);
    listeners.get('status')?.({ data: JSON.stringify(jobStatus('running')) } as MessageEvent);
    listeners.get('result')?.({ data: JSON.stringify(jobStatus('succeeded')) } as MessageEvent);
    expect(statuses.map((status) => status.status)).toEqual(['running', 'succeeded']);
    expect(close).toHaveBeenCalledOnce();
    expect(errors).toEqual([]);
  });

  it('refuse un événement SSE qui ne respecte pas le contrat', () => {
    let listener: ((event: MessageEvent) => void) | undefined;
    const close = vi.fn();
    class MockEventSource {
      onerror: (() => void) | null = null;
      addEventListener(_event: string, callback: (event: MessageEvent) => void): void { listener = callback; }
      close(): void { close(); }
    }
    vi.stubGlobal('EventSource', MockEventSource);
    const errors: Error[] = [];
    subscribeGenerationJob(acceptedJob, () => undefined, (error) => errors.push(error));
    listener?.({ data: '{json invalide' } as MessageEvent);
    expect(close).toHaveBeenCalledOnce();
    expect(errors[0]?.message).toMatch(/JSON|invalide/);
  });
});
