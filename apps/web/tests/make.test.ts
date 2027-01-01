import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestMakeGeneration, requestMakeHealth } from '../src/features/engineering/api';
import type { MakeRequest } from '@nexus-cad/unified-kernel';

const input: MakeRequest = {
  jobId: 'job-web-make',
  domain: 'cad3d',
  prompt: 'Plaque aluminium',
  parameters: { units: 'mm', material: 'aluminium', constraints: ['quatre trous'] },
  referenceImageUrl: 'https://cdn.test/reference.png',
};

const result = {
  ok: true,
  jobId: input.jobId,
  provider: 'make',
  domain: 'cad3d',
  engine: 'openjscad',
  result: { code: 'function main(params) { return cuboid([80, 40, 20]); }', summaryFr: 'Plaque générée', metrics: { triangles: 12, bounds: [[0, 0, 0], [80, 40, 20]] } },
  agentLogs: ['ROUTING', 'CODEGEN', 'VALIDATE', 'DONE'],
  warnings: [],
  durationMs: 42,
  status: 'succeeded',
  completedAt: '2027-01-01T16:11:23.455Z',
} as const;

beforeEach(() => vi.unstubAllGlobals());

describe('client Make relatif', () => {
  it('envoie le contrat complet sans expositions de configuration', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(result), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestMakeGeneration(input)).resolves.toEqual(result);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('/api/ai/make/generate');
    expect(JSON.parse(String(init?.body))).toEqual(input);
  });

  it('remonte le message JSON du serveur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'Configuration serveur absente.' }), { status: 503 })));
    await expect(requestMakeGeneration(input)).rejects.toThrow('Configuration serveur absente.');
  });

  it('remonte les chemins Zod sans exposer la configuration serveur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: false,
      error: 'La réponse Make ne respecte pas le contrat JSON attendu.',
      code: 'MAKE_RESPONSE_INVALID',
      details: { issues: [{ path: 'result.summaryFr', message: 'champ invalide' }] },
    }), { status: 502 })));
    await expect(requestMakeGeneration(input)).rejects.toThrow('result.summaryFr: champ invalide');
  });

  it('valide la santé sans appeler de génération', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ configured: true, provider: 'make' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestMakeHealth()).resolves.toEqual({ configured: true, provider: 'make' });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/ai/make/health');
  });
});
