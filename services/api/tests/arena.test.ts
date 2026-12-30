import { describe, expect, it, vi } from 'vitest';
import { generateEngineering } from '../src/ai/generate-engineering';
import { getArenaHealth } from '../src/ai/health';

const blueprint = {
  schemaVersion: 'nexus.engineering-blueprint/v1',
  domain: 'cad3d',
  title: 'Fixture serveur',
  units: 'mm',
  assumptions: [],
  cad3d: {
    codeLang: 'jscad',
    sourceCode: 'function main(params) { return params; }',
    parameters: [],
    material: {
      albedo: '#808080',
      metalness: 0.2,
      roughness: 0.5,
      density: 7800,
    },
  },
};

const wrongDomainBlueprint = {
  ...blueprint,
  domain: 'mechanical',
  cad3d: undefined,
  mechanical: {
    frame: { origin: [0, 0, 0], xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1] },
    equivalenceClasses: [{ id: 'ground', name: 'Bâti', color: '#808080', isGround: true }],
    solids: [{ id: 'base', name: 'Base', equivalenceClassId: 'ground' }],
    links: [],
  },
};

const env: NodeJS.ProcessEnv = {
  ARENA_API_KEY: 'test-only-key',
  ARENA_BASE_URL: 'https://arena.test/v1',
  ARENA_MODEL: 'test-model',
  NODE_ENV: 'test',
};

function chatResponse(content: string): Response {
  return new Response(JSON.stringify({
    model: 'test-model',
    choices: [{ message: { content } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function requestBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('routeur Arena AI', () => {
  it('envoie la clé uniquement dans l’en-tête serveur et retourne un blueprint validé', async () => {
    const fetchMock = vi.fn(async () => chatResponse(JSON.stringify(blueprint)));
    const result = await generateEngineering(
      { prompt: 'Fixture de test', domain: 'cad3d' },
      { env, fetchImpl: fetchMock as typeof fetch },
    );
    expect(result.blueprint.title).toBe('Fixture serveur');
    expect(result.attempts).toBe(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-only-key' });
    expect(requestBody(init).response_format).toEqual({ type: 'json_object' });
    expect(requestBody(init).temperature).toBe(0.15);
  });

  it('répare une sortie invalide sans inventer de blueprint', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(chatResponse('{invalid'))
      .mockResolvedValueOnce(chatResponse(JSON.stringify(blueprint)));
    const result = await generateEngineering(
      { prompt: 'Fixture de test', domain: 'cad3d' },
      { env, fetchImpl: fetchMock as typeof fetch },
    );
    expect(result.attempts).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(JSON.stringify(requestBody(secondInit).messages)).toContain('ENGINEERING_JSON_INVALID');
  });

  it('répare un blueprint dont le domaine ne correspond pas à la demande', async () => {
    const fetchMock = vi.fn(async () => chatResponse(JSON.stringify(wrongDomainBlueprint)));
    await expect(generateEngineering(
      { prompt: 'Fixture de test', domain: 'cad3d' },
      { env, fetchImpl: fetchMock as typeof fetch },
    )).rejects.toMatchObject({ status: 422, code: 'ENGINEERING_DOMAIN_MISMATCH' });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(requestBody(fetchMock.mock.calls[1]?.[1] as RequestInit).messages)).toContain('ENGINEERING_DOMAIN_MISMATCH');
  });

  it('refuse explicitement une clé absente sans appeler le réseau', async () => {
    const fetchMock = vi.fn();
    await expect(generateEngineering(
      { prompt: 'Fixture de test', domain: 'cad3d' },
      { env: { ...env, ARENA_API_KEY: '' }, fetchImpl: fetchMock as typeof fetch },
    )).rejects.toMatchObject({ status: 401, code: 'ARENA_KEY_MISSING' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retourne une erreur 422 après trois corrections', async () => {
    const fetchMock = vi.fn(async () => chatResponse('{"domain":"cad3d"}'));
    await expect(generateEngineering(
      { prompt: 'Fixture de test', domain: 'cad3d' },
      { env, fetchImpl: fetchMock as typeof fetch },
    )).rejects.toMatchObject({ status: 422, code: 'ENGINEERING_SCHEMA_INVALID' });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('accepte l’ancien nom de variable Vercel sans l’exposer', async () => {
    const fetchMock = vi.fn(async () => chatResponse(JSON.stringify(blueprint)));
    const result = await generateEngineering(
      { prompt: 'Fixture de test', domain: 'cad3d' },
      { env: { ...env, ARENA_API_KEY: '', Arena_API: 'legacy-test-key' }, fetchImpl: fetchMock as typeof fetch },
    );
    expect(result.blueprint.title).toBe('Fixture serveur');
    expect(JSON.stringify(result)).not.toContain('legacy-test-key');
  });

  it('teste la connectivité sans exposer la clé', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'test-model' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    const health = await getArenaHealth({ env, fetchImpl: fetchMock as typeof fetch });
    expect(health).toMatchObject({ configured: true, reachable: true, model: 'test-model' });
    expect(JSON.stringify(health)).not.toContain('test-only-key');
  });
});
