import { describe, expect, it, vi } from 'vitest';
import { generateMechAgent, parseMechGenerationContent, toMechErrorResponse } from '../src/ai/mech-agent';

const generation = {
  scadCode: 'length = 80; // [40:5:120]\ncube([length, 10, 5]);',
  title: 'Plaque MechAgent',
  summaryFr: 'Plaque paramétrique générée par le test.',
  parameters: [{ name: 'length', label: 'Longueur', type: 'number', value: 80, min: 40, max: 120, step: 5, unit: 'mm', group: 'Dimensions' }],
  materialDefault: 'pla',
  warnings: [],
  providerUsed: 'gemini',
  modelUsed: 'ignored-model',
};

const env: NodeJS.ProcessEnv = {
  GEMINI_API_KEY: 'gemini-test-key',
  GEMINI_MODEL: 'gemini-test-model',
  GEMINI_BASE_URL: 'https://gemini.test/v1beta',
  ARENA_API_KEY: 'arena-test-key',
  ARENA_BASE_URL: 'https://arena.test/v1',
  ARENA_MODEL: 'auto',
  NODE_ENV: 'test',
};

function arenaResponse(content: string, status = 200): Response {
  return new Response(JSON.stringify(status === 200 ? {
    model: 'arena-test-model',
    choices: [{ message: { content } }],
  } : { error: { message: 'secret upstream must not escape' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function geminiResponse(content: string, status = 200): Response {
  return new Response(JSON.stringify(status === 200 ? {
    modelVersion: 'gemini-test-model',
    candidates: [{ content: { parts: [{ text: content }] } }],
  } : { error: { message: 'secret upstream must not escape' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function body(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('MechAgent serveur', () => {
  it('envoie arena-auto, stream false et max_tokens 8000 sans exposer la clé', async () => {
    const fetchMock = vi.fn(async () => arenaResponse(JSON.stringify(generation)));
    const result = await generateMechAgent({ prompt: 'Crée une plaque', provider: 'arena' }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result).toMatchObject({ providerUsed: 'arena', modelUsed: 'arena-test-model', title: 'Plaque MechAgent' });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(body(init)).toMatchObject({ model: 'arena-auto', stream: false, max_tokens: 8000 });
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer arena-test-key' });
    expect(JSON.stringify(result)).not.toContain('arena-test-key');
  });

  it('accepte GOOGLE_API_KEY et configure Gemini JSON avec 8000 tokens', async () => {
    const googleEnv = { ...env, GEMINI_API_KEY: '', GOOGLE_API_KEY: 'google-test-key' };
    const fetchMock = vi.fn(async () => geminiResponse(JSON.stringify(generation)));
    const result = await generateMechAgent({ prompt: 'Crée une plaque', provider: 'gemini' }, {
      env: googleEnv,
      fetchImpl: fetchMock as typeof fetch,
      timeoutMs: 1000,
    });
    expect(result.providerUsed).toBe('gemini');
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({ 'x-goog-api-key': 'google-test-key' });
    expect(body(init).generationConfig).toMatchObject({ maxOutputTokens: 8000, responseMimeType: 'application/json' });
  });

  it.each([
    [400, 'ARENA_BAD_REQUEST'],
    [429, 'ARENA_RATE_LIMIT'],
    [503, 'ARENA_UPSTREAM_ERROR'],
  ])('préserve l’erreur amont HTTP %i', async (status, code) => {
    const fetchMock = vi.fn(async () => arenaResponse('', status));
    const error = await generateMechAgent({ prompt: 'Crée une plaque', provider: 'arena' }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status, code });
    expect(toMechErrorResponse(error).status).toBe(status);
    expect(JSON.stringify(error)).not.toContain('secret upstream must not escape');
  });

  it('couvre la lecture du JSON par le timeout', async () => {
    const stalled = { ok: true, status: 200, json: () => new Promise<unknown>(() => undefined) } as unknown as Response;
    const fetchMock = vi.fn(async () => stalled);
    await expect(generateMechAgent({ prompt: 'Crée une plaque', provider: 'arena' }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
      timeoutMs: 5,
    })).rejects.toMatchObject({ status: 504 });
  });

  it('fait un fallback Gemini vers Arena avec arena-auto', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('generativelanguage')) return geminiResponse('', 429);
      return arenaResponse(JSON.stringify(generation));
    });
    const result = await generateMechAgent({ prompt: 'Crée une plaque', provider: 'auto' }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result.providerUsed).toBe('arena');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, arenaInit] = fetchMock.mock.calls[1] ?? [];
    expect(body(arenaInit)).toMatchObject({ model: 'arena-auto', stream: false, max_tokens: 8000 });
  });

  it('fait une passe de réparation avec l’erreur JSON exacte', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      return geminiResponse(calls === 1 ? 'ceci n’est pas du JSON' : JSON.stringify(generation));
    });
    const result = await generateMechAgent({ prompt: 'Crée une plaque', provider: 'gemini' }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result.title).toBe('Plaque MechAgent');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(body(fetchMock.mock.calls[1]?.[1]))).toContain('Erreur JSON/Zod exacte');
  });

  it('refuse une requête invalide avant tout appel réseau', async () => {
    const fetchMock = vi.fn();
    await expect(generateMechAgent({ prompt: '', unexpected: true }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 400, code: 'MECH_REQUEST_INVALID' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valide directement le contrat de réponse IA', () => {
    expect(parseMechGenerationContent(JSON.stringify(generation), 'gemini', 'model-x').providerUsed).toBe('gemini');
  });
});
