import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestMakeGeneration, requestMakeHealth } from '../src/features/engineering/api';
import type { MakeRequest } from '@nexus-cad/unified-kernel';
import { exactMakeResponses } from './make-fixtures';

const input: MakeRequest = {
  jobId: 'test_cad_lite_005',
  domain: 'cad3d',
  prompt: 'Plaque aluminium',
  parameters: { units: 'mm', material: 'aluminium', constraints: ['quatre trous'] },
  referenceImageUrl: 'https://cdn.test/reference.png',
};

const result = exactMakeResponses.cad3d;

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
