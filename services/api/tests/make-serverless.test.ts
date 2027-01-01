import { afterEach, describe, expect, it, vi } from 'vitest';
import generateHandler from '../../../api/ai/make/generate';
import healthHandler from '../../../api/ai/make/health';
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

const body = {
  jobId: 'serverless-make',
  domain: 'cad3d',
  prompt: 'Plaque',
  parameters: { units: 'mm', material: 'aluminium', constraints: [] },
};

afterEach(() => vi.unstubAllEnvs());

describe('handlers Vercel Make', () => {
  it('retourne le 503 explicite sans configuration serveur', async () => {
    vi.stubEnv('MAKE_WEBHOOK_URL', '');
    const response = createResponse();
    await generateHandler({ method: 'POST', body }, response);
    expect(response.statusCode).toBe(503);
    expect(response.body).toEqual({ ok: false, error: 'MAKE_WEBHOOK_URL non configurée côté serveur.' });
  });

  it('retourne uniquement l’état de configuration dans le health check', async () => {
    vi.stubEnv('MAKE_WEBHOOK_URL', 'https://make.test/hook');
    const response = createResponse();
    await healthHandler({ method: 'GET' }, response);
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ configured: true, provider: 'make' });
  });

  it('refuse les méthodes non autorisées', async () => {
    const response = createResponse();
    await generateHandler({ method: 'GET' }, response);
    expect(response.statusCode).toBe(405);
    expect(response.body).toEqual({ ok: false, error: 'Méthode POST requise.' });
  });
});
