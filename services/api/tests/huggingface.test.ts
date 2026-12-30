import { describe, expect, it, vi } from 'vitest';
import { generateEngineering } from '../src/ai/generate-engineering';
import { getHuggingFaceHealth } from '../src/ai/huggingface';

const blueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'cad3d',
  title: 'Fixture Hugging Face',
  units: 'mm',
  assumptions: [],
  cad3d: {
    codeLang: 'jscad',
    sourceCode: 'function main(params) { return cuboid([params.width, 2, 2]); }',
    parameters: [{ name: 'width', label: 'Largeur', default: 2 }],
    material: { albedo: '#808080', metalness: 0.2, roughness: 0.5, density: 7800 },
  },
};

const env: NodeJS.ProcessEnv = {
  NEXUS_AI_DEFAULT_PROVIDER: 'huggingface',
  HF_TOKEN: 'hf-test-only-token',
  HF_MODEL: 'test-org/test-model',
  HF_BASE_URL: 'https://hf.test/v1',
  NODE_ENV: 'test',
};

function response(content: string): Response {
  return new Response(JSON.stringify({
    model: 'test-org/test-model',
    choices: [{ message: { content } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('adaptateur Hugging Face serveur', () => {
  it('utilise le routeur Chat Completions sans exposer le token', async () => {
    const fetchMock = vi.fn(async () => response(JSON.stringify(blueprint)));
    const result = await generateEngineering(
      { prompt: 'Fixture HF', domain: 'cad3d' },
      { env, fetchImpl: fetchMock as typeof fetch },
    );
    expect(result.blueprint.title).toBe('Fixture Hugging Face');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://hf.test/v1/chat/completions');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer hf-test-only-token' });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'test-org/test-model',
      response_format: { type: 'json_object' },
    });
    expect(JSON.stringify(result)).not.toContain('hf-test-only-token');
  });

  it('transmet le fournisseur explicite et l’historique du chat sans secret', async () => {
    const fetchMock = vi.fn(async () => response(JSON.stringify(blueprint)));
    const result = await generateEngineering({
      prompt: 'Ajoute un chanfrein',
      domain: 'cad3d',
      provider: 'huggingface',
      history: [
        { role: 'user', content: 'Crée un support' },
        { role: 'assistant', content: 'Proposition en attente' },
      ],
    }, {
      env: { ...env, NEXUS_AI_DEFAULT_PROVIDER: 'arena', ARENA_API_KEY: 'arena-test-key' },
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result.blueprint.title).toBe('Fixture Hugging Face');
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer hf-test-only-token' });
    const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: unknown }> };
    expect(JSON.stringify(body.messages)).toContain('Crée un support');
    expect(JSON.stringify(body.messages)).toContain('Proposition en attente');
    expect(JSON.stringify(result)).not.toContain('arena-test-key');
  });

  it('refuse une configuration HF incomplète sans appel réseau', async () => {
    const fetchMock = vi.fn();
    await expect(generateEngineering(
      { prompt: 'Fixture HF', domain: 'cad3d' },
      { env: { ...env, HF_TOKEN: '' }, fetchImpl: fetchMock as typeof fetch },
    )).rejects.toMatchObject({ status: 401, code: 'HF_KEY_MISSING' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('expose une santé Zod sans secret', async () => {
    const missing = await getHuggingFaceHealth({ env: { ...env, HF_TOKEN: '' } });
    expect(missing).toMatchObject({ configured: false, reachable: false, capabilities: ['blueprint-chat'] });
    const fetchMock = vi.fn(async () => response('OK'));
    const health = await getHuggingFaceHealth({ env, fetchImpl: fetchMock as typeof fetch });
    expect(health).toMatchObject({ configured: true, reachable: true, model: 'test-org/test-model' });
    expect(JSON.stringify(health)).not.toContain('hf-test-only-token');
  });
});
