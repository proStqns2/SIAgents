import { describe, expect, it, vi } from 'vitest';
import { askDoom } from '../src/doom/ask';
import { getDoomHealth } from '../src/doom/health';

const arenaEnv: NodeJS.ProcessEnv = {
  ARENA_API_KEY: 'arena-test-key',
  ARENA_BASE_URL: 'https://arena.test/v1',
  ARENA_MODEL: 'arena-test-model',
  NODE_ENV: 'test',
};

const hfEnv: NodeJS.ProcessEnv = {
  HF_TOKEN: 'hf-test-key',
  HF_MODEL: 'hf-test-model',
  HF_BASE_URL: 'https://hf.test/v1',
  NODE_ENV: 'test',
};

const geminiEnv: NodeJS.ProcessEnv = {
  GEMINI_API_KEY: 'gemini-test-key',
  GEMINI_MODEL: 'gemini-test-model',
  GEMINI_BASE_URL: 'https://gemini.test/v1beta',
  NODE_ENV: 'test',
};

const openRouterEnv: NodeJS.ProcessEnv = {
  OPENROUTER_API_KEY: 'openrouter-test-key',
  OPENROUTER_MODEL: 'openrouter-test-model',
  OPENROUTER_BASE_URL: 'https://openrouter.test/v1',
  NODE_ENV: 'test',
};

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function textResponse(content: string, model: string): Response {
  return jsonResponse({ model, choices: [{ message: { content } }] });
}

function geminiResponse(content: string, model: string): Response {
  return jsonResponse({
    modelVersion: model,
    candidates: [{ content: { parts: [{ text: content }] } }],
  });
}

function bodyOf(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('providers Doom Solutions additionnels', () => {
  it('appelle OpenRouter avec son modèle et ne retourne pas sa clé', async () => {
    const fetchMock = vi.fn(async () => textResponse('Diagnostic OpenRouter réel', 'openrouter-upstream-model'));
    const result = await askDoom({
      domain: 'computing',
      question: 'Revois cette architecture',
      provider: 'openrouter',
    }, { env: openRouterEnv, fetchImpl: fetchMock as typeof fetch });

    expect(result).toMatchObject({
      answer: 'Diagnostic OpenRouter réel',
      modelUsed: 'openrouter-upstream-model',
      provider: 'openrouter',
      domain: 'computing',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://openrouter.test/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer openrouter-test-key' });
    expect(bodyOf(init)).toMatchObject({ model: 'openrouter-test-model', stream: false });
    expect(bodyOf(init)).not.toHaveProperty('response_format');
    expect(JSON.stringify(bodyOf(init).messages)).toContain('Revois cette architecture');
    expect(JSON.stringify(result)).not.toContain('openrouter-test-key');
  });

  it('traduit le chat Doom vers generateContent de Gemini', async () => {
    const fetchMock = vi.fn(async () => geminiResponse('Diagnostic Gemini réel', 'gemini-upstream-version'));
    const result = await askDoom({
      domain: 'electronics',
      question: 'Diagnostique ce circuit',
      provider: 'gemini',
    }, { env: geminiEnv, fetchImpl: fetchMock as typeof fetch });

    expect(result).toMatchObject({
      answer: 'Diagnostic Gemini réel',
      modelUsed: 'gemini-upstream-version',
      provider: 'gemini',
      domain: 'electronics',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://gemini.test/v1beta/models/gemini-test-model:generateContent');
    expect(init?.headers).toMatchObject({ 'x-goog-api-key': 'gemini-test-key' });
    const body = bodyOf(init);
    expect(body).toHaveProperty('contents');
    expect(body).toHaveProperty('systemInstruction');
    expect(body).not.toHaveProperty('response_format');
    expect(JSON.stringify(body.contents)).toContain('Diagnostique ce circuit');
    expect(JSON.stringify(result)).not.toContain('gemini-test-key');
  });

  it('sonde les quatre providers sans exposer leurs identifiants', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://arena.test/v1/models') {
        return jsonResponse({ data: [{ id: 'arena-test-model' }] });
      }
      if (url.startsWith('https://gemini.test/')) return geminiResponse('OK', 'gemini-test-model');
      if (url.startsWith('https://openrouter.test/')) return textResponse('OK', 'openrouter-test-model');
      return textResponse('OK', 'hf-test-model');
    });
    const health = await getDoomHealth({
      env: { ...arenaEnv, ...hfEnv, ...geminiEnv, ...openRouterEnv },
      probe: true,
      fetchImpl: fetchMock as typeof fetch,
    });

    expect(health.providers).toHaveLength(4);
    expect(health.providers.every((provider) => provider.configured && provider.reachable)).toBe(true);
    const serialized = JSON.stringify(health);
    for (const secret of ['arena-test-key', 'hf-test-key', 'gemini-test-key', 'openrouter-test-key']) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('refuse Gemini et OpenRouter non configurés sans appeler le réseau', async () => {
    const fetchMock = vi.fn();
    await expect(askDoom({ domain: 'civil', question: 'Test', provider: 'gemini' }, {
      env: {},
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 401, code: 'GEMINI_KEY_MISSING' });
    await expect(askDoom({ domain: 'civil', question: 'Test', provider: 'openrouter' }, {
      env: {},
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 401, code: 'OPENROUTER_KEY_MISSING' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
