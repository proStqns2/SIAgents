import { describe, expect, it, vi } from 'vitest';
import { generateCadamAgent, parseCadamArtifactContent } from '../src/ai/cadam-agent';

const artifact = {
  title: 'Équerre CADAM',
  version: 'v1',
  code: 'width = 60; // [20:5:120]\ncube([width, 20, 5]);',
};

const openRouterEnv: NodeJS.ProcessEnv = {
  OPENROUTER_API_KEY: 'openrouter-test-key',
  OPENROUTER_MODEL: 'test/cad-model',
  OPENROUTER_BASE_URL: 'https://openrouter.test/v1',
  NODE_ENV: 'test',
};

function openRouterResponse(content: string, status = 200): Response {
  return new Response(JSON.stringify(status === 200 ? {
    model: 'test/cad-model',
    choices: [{ message: { content } }],
  } : { error: { message: 'upstream secret must not escape' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function geminiResponse(content: string, status = 200): Response {
  return new Response(JSON.stringify(status === 200 ? {
    modelVersion: 'gemini-test-model',
    candidates: [{ content: { parts: [{ text: content }] } }],
  } : { error: { message: 'upstream secret must not escape' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('CADAM agent serveur', () => {
  it('lit le contrat build_parametric_model et retire les fences SCAD', () => {
    const result = parseCadamArtifactContent(JSON.stringify({
      artifact: { ...artifact, code: `\`\`\`scad\n${artifact.code}\n\`\`\`` },
    }));
    expect(result.artifact).toEqual(artifact);
  });

  it('rejette une réponse qui n’est pas un artifact CADAM', () => {
    expect(() => parseCadamArtifactContent('{"title":"Incomplete"}')).toThrowError(
      expect.objectContaining({ code: 'CADAM_RESPONSE_INVALID' }),
    );
  });

  it('appelle OpenRouter avec le prompt CADAM et sans exposer la clé', async () => {
    const fetchMock = vi.fn(async () => openRouterResponse(JSON.stringify(artifact)));
    const result = await generateCadamAgent({ prompt: 'Crée une équerre de 60 mm', provider: 'openrouter' }, {
      env: openRouterEnv,
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result).toMatchObject({
      artifact,
      providerUsed: 'openrouter',
      modelUsed: 'test/cad-model',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://openrouter.test/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer openrouter-test-key' });
    expect(requestBody(init)).toMatchObject({
      model: 'test/cad-model',
      response_format: { type: 'json_object' },
      max_tokens: 16_000,
    });
    expect(JSON.stringify(requestBody(init).messages)).toContain('build_parametric_model');
    expect(JSON.stringify(result)).not.toContain('openrouter-test-key');
  });

  it('utilise le fallback auto vers Gemini après une erreur de quota', async () => {
    const env = {
      ...openRouterEnv,
      GEMINI_API_KEY: 'gemini-test-key',
      GEMINI_MODEL: 'gemini-test-model',
      GEMINI_BASE_URL: 'https://gemini.test/v1beta',
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('openrouter.test')) return openRouterResponse('', 429);
      return geminiResponse(JSON.stringify(artifact));
    });
    const result = await generateCadamAgent({ prompt: 'Crée une équerre', provider: 'auto' }, {
      env,
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result.providerUsed).toBe('gemini');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('répare une première réponse JSON invalide', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      return openRouterResponse(calls === 1 ? 'pas du JSON' : JSON.stringify(artifact));
    });
    const result = await generateCadamAgent({ prompt: 'Crée une équerre', provider: 'openrouter' }, {
      env: openRouterEnv,
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result.artifact.title).toBe(artifact.title);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuse une configuration absente sans appel réseau', async () => {
    const fetchMock = vi.fn();
    await expect(generateCadamAgent({ prompt: 'Crée une équerre' }, {
      env: { NODE_ENV: 'test' },
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 503, code: 'CADAM_PROVIDERS_NOT_CONFIGURED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valide la requête avant tout appel réseau', async () => {
    const fetchMock = vi.fn();
    await expect(generateCadamAgent({ prompt: '', unexpected: true }, {
      env: openRouterEnv,
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 400, code: 'CADAM_REQUEST_INVALID' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
