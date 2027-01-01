import { MakeGenerationResultSchema, type MakeGenerationResult } from '@nexus-cad/unified-kernel';
import cad3dPayload from '../../../test-fixtures/make/cad3d.json';
import sysmlPayload from '../../../test-fixtures/make/sysml.json';
import electronicsPayload from '../../../test-fixtures/make/electronics.json';
import workflowPayload from '../../../test-fixtures/make/workflow.json';

/** Payloads HTTP 200 verbatim fournis par le webhook Make. */
export const exactMakePayloads = {
  cad3d: cad3dPayload,
  sysml: sysmlPayload,
  electronics: electronicsPayload,
  workflow: workflowPayload,
} as const;

export type ExactMakeDomain = keyof typeof exactMakePayloads;
type ExactPayload = (typeof exactMakePayloads)[ExactMakeDomain];

const durationsMs: Record<ExactMakeDomain, number> = {
  cad3d: 2168,
  sysml: 1647,
  electronics: 2876,
  workflow: 2386,
};

function normalize(payload: ExactPayload, durationMs: number): MakeGenerationResult {
  return MakeGenerationResultSchema.parse({
    ok: true,
    jobId: payload.jobId,
    provider: 'make',
    domain: payload.domain,
    engine: payload.engine,
    result: payload.result,
    agentLogs: payload.agentLogs.map((entry) => `${entry.step} · ${entry.message}`),
    warnings: [],
    durationMs,
    status: payload.status,
    completedAt: payload.completedAt,
  });
}

/** Réponses normalisées par /api/ai/make/generate, sans approximation des résultats. */
export const exactMakeResponses: Record<ExactMakeDomain, MakeGenerationResult> = {
  cad3d: normalize(cad3dPayload, durationsMs.cad3d),
  sysml: normalize(sysmlPayload, durationsMs.sysml),
  electronics: normalize(electronicsPayload, durationsMs.electronics),
  workflow: normalize(workflowPayload, durationsMs.workflow),
};
