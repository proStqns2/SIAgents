import { describe, expect, it, vi } from 'vitest';
import type { MakeDomain, MakeRequest } from '@nexus-cad/unified-kernel';
import cad3dPayload from '../../../test-fixtures/make/cad3d.json';
import sysmlPayload from '../../../test-fixtures/make/sysml.json';
import electronicsPayload from '../../../test-fixtures/make/electronics.json';
import workflowPayload from '../../../test-fixtures/make/workflow.json';
import { generateMake, toMakeErrorResponse } from '../src/ai/make';

const env: NodeJS.ProcessEnv = {
  MAKE_WEBHOOK_URL: 'https://make.test/contract-hook',
  MAKE_WEBHOOK_API_KEY: 'contract-test-key',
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

async function generateFromPayload(payload: unknown, domain: MakeDomain, jobId: string) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  }));
  const result = await generateMake(requestFor(domain, jobId), {
    env,
    fetchImpl: fetchMock as typeof fetch,
    now: () => 1_000,
  });
  return { result, fetchMock };
}

describe('contrats Make.com verbatim', () => {
  it('accepte le payload cad3d exact avec sourceCode, metrics, logs step et completedAt', async () => {
    const { result } = await generateFromPayload(cad3dPayload, 'cad3d', 'test_cad_lite_005');
    expect(result).toMatchObject({
      jobId: 'test_cad_lite_005',
      status: 'succeeded',
      domain: 'cad3d',
      engine: 'jscad',
      completedAt: '2027-01-01T16:11:23.455Z',
    });
    expect(result.result).toEqual(cad3dPayload.result);
    expect(result.agentLogs).toEqual([
      'ROUTING · Routed to cad3d agent',
      'CODEGEN · Gemini generation completed',
      'VALIDATE · JSON schema verified',
    ]);
  });

  it('accepte le payload sysml exact avec diagramCode et les arêtes sans id', async () => {
    const { result } = await generateFromPayload(sysmlPayload, 'sysml', 'test_sysml_lite_005');
    expect(result).toMatchObject({ jobId: 'test_sysml_lite_005', engine: 'openflowkit', status: 'succeeded' });
    expect(result.result).toEqual(sysmlPayload.result);
  });

  it('accepte le payload electronics exact avec components, connections et formulasLatex', async () => {
    const { result } = await generateFromPayload(electronicsPayload, 'electronics', 'test_elec_lite_005');
    expect(result).toMatchObject({ jobId: 'test_elec_lite_005', engine: 'circuit_ir', status: 'succeeded' });
    expect(result.result).toEqual(electronicsPayload.result);
  });

  it('accepte le payload workflow exact avec le graphe React Flow complet et sourceHandle', async () => {
    const { result } = await generateFromPayload(workflowPayload, 'workflow', 'test_wf_lite_005');
    expect(result).toMatchObject({ jobId: 'test_wf_lite_005', engine: 'reactflow_dag', status: 'succeeded' });
    expect(result.result).toEqual(workflowPayload.result);
  });

  it('détaille les champs fautifs sans exposer la configuration Make', async () => {
    const invalidPayload = {
      ...cad3dPayload,
      result: { ...cad3dPayload.result, summaryFr: 42, unexpectedField: true },
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(invalidPayload), { status: 200 }));
    const error = await generateMake(requestFor('cad3d', 'invalid-contract'), {
      env,
      fetchImpl: fetchMock as typeof fetch,
    }).catch((caught: unknown) => caught);
    const response = toMakeErrorResponse(error);
    expect(response.status).toBe(502);
    expect(response.body.error).toContain('result.summaryFr');
    expect(response.body.error).toContain('result.unexpectedField');
    expect(JSON.stringify(response.body)).not.toContain(env.MAKE_WEBHOOK_URL);
    expect(JSON.stringify(response.body)).not.toContain(env.MAKE_WEBHOOK_API_KEY);
  });
});
