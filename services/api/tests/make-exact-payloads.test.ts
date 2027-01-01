import { describe, expect, it, vi } from 'vitest';
import type { MakeDomain, MakeRequest } from '@nexus-cad/unified-kernel';
import cad3dPayload from '../../../test-fixtures/make/cad3d.json';
import sysmlPayload from '../../../test-fixtures/make/sysml.json';
import electronicsPayload from '../../../test-fixtures/make/electronics.json';
import workflowPayload from '../../../test-fixtures/make/workflow.json';
import { generateMake, toMakeErrorResponse } from '../src/ai/make';

const cases = [
  { domain: 'cad3d', payload: cad3dPayload },
  { domain: 'sysml', payload: sysmlPayload },
  { domain: 'electronics', payload: electronicsPayload },
  { domain: 'workflow', payload: workflowPayload },
] as const;

const env: NodeJS.ProcessEnv = {
  MAKE_WEBHOOK_URL: 'https://make.test/exact-hook',
  MAKE_WEBHOOK_API_KEY: 'exact-test-key',
  NODE_ENV: 'test',
};

function requestFor(domain: MakeDomain, jobId: string): MakeRequest {
  return {
    jobId,
    domain,
    prompt: 'Générer le résultat demandé',
    parameters: { units: 'mm', material: 'aluminium', constraints: [] },
  };
}

describe('payloads HTTP 200 verbatim du webhook Make', () => {
  it.each(cases)('accepte le payload $domain sans modifier son résultat', async ({ domain, payload }) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    const result = await generateMake(requestFor(domain, payload.jobId), {
      env,
      fetchImpl: fetchMock as typeof fetch,
      now: () => 1_000,
    });
    expect(result).toMatchObject({
      ok: true,
      jobId: payload.jobId,
      provider: 'make',
      domain: payload.domain,
      engine: payload.engine,
      status: 'succeeded',
      completedAt: payload.completedAt,
    });
    expect(result.result).toEqual(payload.result);
    expect(result.agentLogs).toEqual(payload.agentLogs.map((entry) => `${entry.step} · ${entry.message}`));
    expect(JSON.stringify(result)).not.toContain(env.MAKE_WEBHOOK_URL);
    expect(JSON.stringify(result)).not.toContain(env.MAKE_WEBHOOK_API_KEY);
  });

  it('conserve le source CAD et les trois nœuds SysML verbatim', () => {
    expect(cad3dPayload.result.sourceCode).toContain('// Main body');
    expect(cad3dPayload.result.sourceCode).toContain('const bracket = subtract(base, [hole1, hole2]);');
    expect(sysmlPayload.result.graph.nodes).toHaveLength(3);
    expect(sysmlPayload.result.graph.edges).toHaveLength(2);
  });

  it('conserve les sept nœuds et les handles du workflow verbatim', () => {
    expect(workflowPayload.result.graph.nodes).toHaveLength(7);
    expect(workflowPayload.result.graph.edges[4]?.sourceHandle).toBe('true');
  });

  it('renvoie les chemins exacts des champs invalides sans secrets', async () => {
    const invalidPayload = {
      ...cad3dPayload,
      result: { ...cad3dPayload.result, summaryFr: 42, unexpectedField: true },
    };
    const error = await generateMake(requestFor('cad3d', 'invalid-exact'), {
      env,
      fetchImpl: vi.fn(async () => new Response(JSON.stringify(invalidPayload), { status: 200 })) as typeof fetch,
    }).catch((caught: unknown) => caught);
    const response = toMakeErrorResponse(error);
    expect(response.status).toBe(502);
    expect(response.body.error).toContain('result.summaryFr');
    expect(response.body.error).toContain('result.unexpectedField');
    expect(JSON.stringify(response.body)).not.toContain(env.MAKE_WEBHOOK_URL);
    expect(JSON.stringify(response.body)).not.toContain(env.MAKE_WEBHOOK_API_KEY);
  });

  it('remonte le chemin précis d’une issue imbriquée dans agentLogs', async () => {
    const invalidPayload = {
      ...cad3dPayload,
      agentLogs: [{ step: 'ROUTING', message: 42 }],
    };
    const error = await generateMake(requestFor('cad3d', 'invalid-log'), {
      env,
      fetchImpl: vi.fn(async () => new Response(JSON.stringify(invalidPayload), { status: 200 })) as typeof fetch,
    }).catch((caught: unknown) => caught);
    const response = toMakeErrorResponse(error);
    expect(response.status).toBe(502);
    expect(response.body.error).toContain('agentLogs.0.message');
  });

  it('remonte le chemin précis d’une position invalide dans le graphe', async () => {
    const invalidPayload = {
      ...workflowPayload,
      result: {
        ...workflowPayload.result,
        graph: {
          ...workflowPayload.result.graph,
          nodes: [{ ...workflowPayload.result.graph.nodes[0], position: { x: '50', y: 100 } }],
        },
      },
    };
    const error = await generateMake(requestFor('workflow', 'invalid-graph'), {
      env,
      fetchImpl: vi.fn(async () => new Response(JSON.stringify(invalidPayload), { status: 200 })) as typeof fetch,
    }).catch((caught: unknown) => caught);
    const response = toMakeErrorResponse(error);
    expect(response.status).toBe(502);
    expect(response.body.error).toContain('result.graph.nodes.0.position.x');
  });
});
