import { describe, expect, it, vi } from 'vitest';
import { askDoom } from '../src/doom/ask';
import { getDoomHealth } from '../src/doom/health';

const arenaEnv: NodeJS.ProcessEnv = {
  ARENA_API_KEY: 'doom-test-key',
  ARENA_BASE_URL: 'https://arena.test/v1',
  ARENA_MODEL: 'doom-test-model',
  NODE_ENV: 'test',
};

const hfEnv: NodeJS.ProcessEnv = {
  HF_TOKEN: 'doom-hf-test-key',
  HF_MODEL: 'doom-org/doom-model',
  HF_BASE_URL: 'https://hf.test/v1',
  NODE_ENV: 'test',
};

function textResponse(content: string, model: string): Response {
  return new Response(JSON.stringify({
    model,
    choices: [{ message: { content } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function bodyOf(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('agents Doom Solutions', () => {
  it('appelle Arena avec le domaine, la question et l’historique sans réponse fictive', async () => {
    const fetchMock = vi.fn(async () => textResponse('Analyse upstream réelle', 'arena-upstream-model'));
    const result = await askDoom({
      domain: 'mechanical',
      question: 'Vérifie ce pivot',
      history: [{ role: 'user', content: 'Contexte initial' }],
      provider: 'arena',
    }, { env: arenaEnv, fetchImpl: fetchMock as typeof fetch });

    expect(result).toMatchObject({
      answer: 'Analyse upstream réelle',
      modelUsed: 'arena-upstream-model',
      provider: 'arena',
      domain: 'mechanical',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://arena.test/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer doom-test-key' });
    const body = bodyOf(init);
    expect(body).not.toHaveProperty('response_format');
    expect(JSON.stringify(body.messages)).toContain('Vérifie ce pivot');
    expect(JSON.stringify(body.messages)).toContain('Contexte initial');
    expect(JSON.stringify(body.messages)).toContain('Mécanique');
    expect(JSON.stringify(result)).not.toContain('doom-test-key');
  });

  it('utilise Hugging Face uniquement lorsque le fournisseur est demandé', async () => {
    const fetchMock = vi.fn(async () => textResponse('Réponse Hugging Face réelle', 'hf-upstream-model'));
    const result = await askDoom({
      domain: 'electronics',
      question: 'Analyse cette netlist',
      provider: 'huggingface',
    }, { env: { ...arenaEnv, ...hfEnv }, fetchImpl: fetchMock as typeof fetch });

    expect(result.provider).toBe('huggingface');
    expect(result.answer).toBe('Réponse Hugging Face réelle');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://hf.test/v1/chat/completions');
    expect(bodyOf(init)).toMatchObject({ model: 'doom-org/doom-model' });
    expect(bodyOf(init)).not.toHaveProperty('response_format');
    expect(JSON.stringify(result)).not.toContain('doom-hf-test-key');
  });

  it('refuse une configuration absente sans appeler le réseau', async () => {
    const fetchMock = vi.fn();
    await expect(askDoom({ domain: 'civil', question: 'Dimensionne cette poutre' }, {
      env: { ...arenaEnv, ARENA_API_KEY: '' },
      fetchImpl: fetchMock as typeof fetch,
    })).rejects.toMatchObject({ status: 401, code: 'ARENA_KEY_MISSING' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valide la requête et ne retourne aucune clé dans les statuses', async () => {
    await expect(askDoom({ domain: 'unknown', question: 'Test' }, { env: arenaEnv })).rejects.toMatchObject({
      status: 422,
      code: 'DOOM_REQUEST_INVALID',
    });
    const health = await getDoomHealth({ env: { ...arenaEnv, ...hfEnv } });
    expect(health.providers.map((provider) => provider.provider)).toEqual([
      'arena', 'huggingface', 'gemini', 'openrouter',
    ]);
    expect(health.providers.every((provider) => provider.reachable === null)).toBe(true);
    expect(JSON.stringify(health)).not.toContain('doom-test-key');
    expect(JSON.stringify(health)).not.toContain('doom-hf-test-key');
  });
});
