import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import healthHandler from '../../../api/ai/health';
import { generateMechAgent } from '../src/ai/mech-agent';
import { generateCadamAgent } from '../src/ai/cadam-agent';
import type { ServerlessResponse } from '../src/ai/serverless';

vi.mock('../src/ai/mech-agent', async () => {
  const actual = await vi.importActual<typeof import('../src/ai/mech-agent')>('../src/ai/mech-agent');
  return { ...actual, generateMechAgent: vi.fn() };
});

vi.mock('../src/ai/cadam-agent', async () => {
  const actual = await vi.importActual<typeof import('../src/ai/cadam-agent')>('../src/ai/cadam-agent');
  return { ...actual, generateCadamAgent: vi.fn() };
});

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

function clearProviderConfiguration(): void {
  for (const name of [
    'ARENA_API_KEY', 'Arena_API', 'HF_TOKEN', 'HUGGINGFACEHUB_API_TOKEN', 'HF_MODEL',
  ]) vi.stubEnv(name, '');
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe('handler Serverless de santé IA partagée', () => {
  it('conserve la sonde Arena sur la route par défaut', async () => {
    clearProviderConfiguration();
    const response = createResponse();
    await healthHandler({ method: 'GET' }, response);
    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({ configured: false, reachable: false });
    expect(JSON.stringify(response.body)).toContain('ARENA_API_KEY');
  });

  it('route Hugging Face via le paramètre ajouté par la rewrite Vercel', async () => {
    clearProviderConfiguration();
    const response = createResponse();
    await healthHandler({ method: 'GET', query: { provider: 'huggingface' } }, response);
    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({
      configured: false,
      reachable: false,
      capabilities: ['blueprint-chat'],
    });
    expect(JSON.stringify(response.body)).toContain('HF_TOKEN');
  });

  it('partage cette fonction pour la génération MechAgent sur la route publique', async () => {
    const requestBody = { prompt: 'Crée une équerre.' };
    vi.mocked(generateMechAgent).mockResolvedValueOnce({
      status: 'proposed',
      code: 'L-equerre',
      summary: 'Équerre proposée.',
    });
    const response = createResponse();
    await healthHandler({ method: 'POST', body: requestBody, query: { provider: 'mech-agent' } }, response);
    expect(generateMechAgent).toHaveBeenCalledWith(requestBody);
    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({ status: 'proposed', code: 'L-equerre' });
  });

  it('route CADAM via la rewrite Vercel sans créer de fonction supplémentaire', async () => {
    const requestBody = { prompt: 'Crée une équerre CADAM.' };
    vi.mocked(generateCadamAgent).mockResolvedValueOnce({
      artifact: { title: 'Équerre', version: 'v1', code: 'cube([20, 20, 5]); // test' },
      message: 'Proposition prête.',
      providerUsed: 'openrouter',
      modelUsed: 'test/model',
    });
    const response = createResponse();
    await healthHandler({ method: 'POST', body: requestBody, query: { provider: 'cadam' } }, response);
    expect(generateCadamAgent).toHaveBeenCalledWith(requestBody);
    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({ artifact: { title: 'Équerre' }, providerUsed: 'openrouter' });
  });

  it('conserve l’erreur 405 de la génération MechAgent sans méthode POST', async () => {
    const response = createResponse();
    await healthHandler({ method: 'GET', query: { provider: 'mech-agent' } }, response);
    expect(response.statusCode).toBe(405);
    expect(generateMechAgent).not.toHaveBeenCalled();
  });
});
