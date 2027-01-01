import { afterEach, describe, expect, it, vi } from 'vitest';
import healthHandler from '../../../api/ai/health';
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

function clearProviderConfiguration(): void {
  for (const name of [
    'ARENA_API_KEY', 'Arena_API', 'HF_TOKEN', 'HUGGINGFACEHUB_API_TOKEN', 'HF_MODEL',
  ]) vi.stubEnv(name, '');
}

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
});
