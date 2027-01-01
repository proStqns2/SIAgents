import { afterEach, describe, expect, it, vi } from 'vitest';
import askHandler from '../../../api/doom/ask';
import healthHandler from '../../../api/doom/health';
import type { ServerlessResponse } from '../src/ai/serverless';

interface TestResponse extends ServerlessResponse {
  statusCode: number;
  body: unknown;
}

function createResponse(): TestResponse {
  const response: TestResponse = {
    statusCode: 200,
    body: undefined,
    status(code) {
      response.statusCode = code;
      return response;
    },
    json(body) {
      response.body = body;
    },
  };
  return response;
}

function textResponse(content: string, model: string): Response {
  return new Response(JSON.stringify({ model, choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('handlers Serverless Doom Solutions', () => {
  it('exécute le POST avec le provider serveur et retourne la réponse upstream', async () => {
    vi.stubEnv('ARENA_API_KEY', 'serverless-test-key');
    vi.stubEnv('ARENA_BASE_URL', 'https://arena.test/v1');
    vi.stubEnv('ARENA_MODEL', 'serverless-test-model');
    const fetchMock = vi.fn(async () => textResponse('Réponse Serverless réelle', 'serverless-upstream-model'));
    vi.stubGlobal('fetch', fetchMock);
    const response = createResponse();

    await askHandler({
      method: 'POST',
      body: { domain: 'mechanical', question: 'Vérifie ce pivot', provider: 'arena' },
    }, response);

    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({
      answer: 'Réponse Serverless réelle',
      modelUsed: 'serverless-upstream-model',
      provider: 'arena',
      domain: 'mechanical',
    });
    expect(JSON.stringify(response.body)).not.toContain('serverless-test-key');
  });

  it('expose les quatre statuts sans sonde et sans secret', async () => {
    for (const name of ['ARENA_API_KEY', 'Arena_API', 'HF_TOKEN', 'HUGGINGFACEHUB_API_TOKEN', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY']) {
      vi.stubEnv(name, '');
    }
    const response = createResponse();
    await healthHandler({ method: 'GET', query: { probe: 'false' } }, response);

    expect(response.statusCode).toBe(200);
    const body = response.body as { providers: Array<{ provider: string; reachable: null }> };
    expect(body.providers.map((provider) => provider.provider)).toEqual([
      'arena', 'huggingface', 'gemini', 'openrouter',
    ]);
    expect(body.providers.every((provider) => provider.reachable === null)).toBe(true);
  });

  it('refuse les méthodes non autorisées', async () => {
    const response = createResponse();
    await askHandler({ method: 'GET' }, response);
    expect(response.statusCode).toBe(405);
    expect(response.body).toMatchObject({ error: { code: 'METHOD_NOT_ALLOWED' } });
  });
});
