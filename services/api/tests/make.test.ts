import { describe, expect, it, vi } from 'vitest';
import { generateMake, getMakeHealth, toMakeErrorResponse } from '../src/ai/make';

const request = {
  jobId: 'job-make-test',
  domain: 'cad3d',
  prompt: 'Crée une plaque de 80 mm',
  parameters: { units: 'mm', material: 'aluminium', constraints: ['quatre trous'] },
} as const;

const env: NodeJS.ProcessEnv = {
  MAKE_WEBHOOK_URL: 'https://make.test/hook',
  MAKE_WEBHOOK_API_KEY: 'make-test-key',
  NODE_ENV: 'test',
};

describe('provider Make serveur', () => {
  it('envoie le contrat JSON et la clé uniquement dans un header serveur', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      result: { code: 'function main(params) { return cuboid([80, 40, 20]); }', metrics: { triangles: 12 } },
      agentLogs: [{ stage: 'CODEGEN', message: 'source produite' }],
      warnings: [{ code: 'W1', message: 'à vérifier' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    let clock = 100;
    const result = await generateMake(request, {
      env,
      fetchImpl: fetchMock as typeof fetch,
      now: () => clock++,
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://make.test/hook');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json', 'x-make-apikey': 'make-test-key' });
    expect(JSON.parse(String(init?.body))).toEqual(request);
    expect(result).toMatchObject({
      ok: true,
      jobId: request.jobId,
      provider: 'make',
      domain: 'cad3d',
      engine: 'openjscad',
      agentLogs: ['CODEGEN · source produite'],
      warnings: ['W1 · à vérifier'],
    });
    expect(JSON.stringify(result)).not.toContain('make-test-key');
    expect(JSON.stringify(result)).not.toContain('https://make.test/hook');
  });

  it('omet x-make-apikey lorsque la clé n’est pas définie', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ result: { bom: [] } }), { status: 200 }));
    await generateMake({ ...request, domain: 'mechanical' }, {
      env: { ...env, MAKE_WEBHOOK_API_KEY: '' },
      fetchImpl: fetchMock as typeof fetch,
    });
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers['x-make-apikey']).toBeUndefined();
  });

  it('retourne le 503 explicite demandé lorsqu’aucune URL n’est configurée', async () => {
    const fetchMock = vi.fn();
    const error = await generateMake(request, { env: { ...env, MAKE_WEBHOOK_URL: '' }, fetchImpl: fetchMock as typeof fetch })
      .catch((caught: unknown) => caught);
    expect(toMakeErrorResponse(error)).toEqual({
      status: 503,
      body: { ok: false, error: 'MAKE_WEBHOOK_URL non configurée côté serveur.' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuse les champs inconnus de la requête', async () => {
    const fetchMock = vi.fn();
    await expect(generateMake({ ...request, unexpected: true }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 422, code: 'MAKE_REQUEST_INVALID' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('traduit une réponse non JSON et les erreurs upstream en français', async () => {
    await expect(generateMake(request, {
      env,
      fetchImpl: vi.fn(async () => new Response('<html>Make</html>', { status: 200 })) as typeof fetch,
    })).rejects.toMatchObject({ status: 502, message: 'La réponse Make n’est pas du JSON valide.' });
    for (const [status, code] of [[400, 'MAKE_BAD_REQUEST'], [401, 'MAKE_UNAUTHORIZED'], [429, 'MAKE_RATE_LIMIT']] as const) {
      await expect(generateMake(request, {
        env,
        fetchImpl: vi.fn(async () => new Response('{}', { status })) as typeof fetch,
      })).rejects.toMatchObject({ status, code });
    }
  });

  it('annule un appel qui dépasse le timeout', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    await expect(generateMake(request, {
      env,
      fetchImpl: fetchMock as typeof fetch,
      timeoutMs: 5,
    })).rejects.toMatchObject({ status: 504, code: 'MAKE_TIMEOUT' });
  });

  it('expose une santé légère sans appel réseau', () => {
    expect(getMakeHealth({ ...env, MAKE_WEBHOOK_URL: '' })).toEqual({ configured: false, provider: 'make' });
    expect(getMakeHealth(env)).toEqual({ configured: true, provider: 'make' });
  });
});
