import { describe, expect, it, vi } from 'vitest';
import type { MakeDomain, MakeRequest } from '@nexus-cad/unified-kernel';
import { generateMake, toMakeErrorResponse } from '../src/ai/make';

const cad3dPayload = {
  jobId: 'test_cad_lite_005',
  status: 'succeeded',
  domain: 'cad3d',
  engine: 'jscad',
  result: {
    engine: 'jscad',
    sourceCode: `const { cuboid, cylinder } = jscad.primitives;
const { translate, subtract } = jscad.booleans;

function main(params) {
  const width = 80;
  const length = 60;
  const thickness = 5;
  const holeRadius = 4;
  const base = cuboid({ size: [width, length, thickness] });
  const hole1 = translate([-20, 0, -thickness], cylinder({ radius: holeRadius, height: thickness * 3 }));
  const hole2 = translate([20, 0, -thickness], cylinder({ radius: holeRadius, height: thickness * 3 }));
  return subtract(base, [hole1, hole2]);
}`,
    summaryFr: 'Équerre de fixation rectangulaire de 80x60x5 mm percée de deux trous de diamètre 8 mm.',
    metrics: { boundingBoxMm: [80, 60, 5], estimatedMassKg: 0.052, material: 'Aluminium 6061-T6' },
    warnings: [],
  },
  agentLogs: [
    { step: 'ROUTING', message: 'Routed to cad3d agent' },
    { step: 'CODEGEN', message: 'Gemini generation completed' },
    { step: 'VALIDATE', message: 'JSON schema verified' },
  ],
  completedAt: '2027-01-01T16:11:23.455Z',
};

const sysmlPayload = {
  jobId: 'test_sysml_lite_005',
  status: 'succeeded',
  domain: 'sysml',
  engine: 'openflowkit',
  result: {
    engine: 'openflowkit',
    diagramCode: `classDiagram
    direction LR
    class Rover {
        +batterie: Batterie
        +panneauSolaire: PanneauSolaire
    }
    class Batterie {
        +capacite: Real
        +niveauCharge: Real
    }
    class PanneauSolaire {
        +surface: Real
        +puissanceNominale: Real
    }
    Rover *-- Batterie : contient
    Rover *-- PanneauSolaire : contient`,
    graph: {
      nodes: [{ id: 'Rover', label: 'Rover', type: 'block' }],
      edges: [{ source: 'Rover', target: 'Batterie', relation: 'composition' }],
    },
    summaryFr: 'Diagramme de définition de bloc (BDD) SysML simple.',
    warnings: [],
  },
  agentLogs: [
    { step: 'ROUTING', message: 'Routed to sysml agent' },
    { step: 'CODEGEN', message: 'Gemini generation completed' },
    { step: 'VALIDATE', message: 'JSON schema verified' },
  ],
  completedAt: '2027-01-01T16:11:25.099Z',
};

const electronicsPayload = {
  jobId: 'test_elec_lite_005',
  status: 'succeeded',
  domain: 'electronics',
  engine: 'circuit_ir',
  result: {
    engine: 'circuit_ir',
    components: [{ id: 'U1', type: 'LM7805', description: 'Régulateur de tension linéaire fixe 5V, 1A', package: 'TO-220' }],
    connections: [{ from: 'VIN', to: 'U1:IN' }],
    formulasLatex: ['V_{OUT} = 5\\text{V}'],
    summaryFr: 'Circuit régulateur de tension linéaire basé sur le LM7805.',
    warnings: ["La tension d'entrée doit toujours être supérieure à la tension de sortie d'au moins 2 à 2.5V."],
  },
  agentLogs: [
    { step: 'ROUTING', message: 'Routed to electronics agent' },
    { step: 'CODEGEN', message: 'Gemini generation completed' },
    { step: 'VALIDATE', message: 'JSON schema verified' },
  ],
  completedAt: '2027-01-01T16:12:34.547Z',
};

const workflowPayload = {
  jobId: 'test_wf_lite_005',
  status: 'succeeded',
  domain: 'workflow',
  engine: 'reactflow_dag',
  result: {
    engine: 'reactflow_dag',
    graph: {
      nodes: [{
        id: 'node_1',
        type: 'trigger',
        position: { x: 50, y: 100 },
        data: { label: 'Prompt Utilisateur', description: 'Réception du prompt textuel' },
      }],
      edges: [{ id: 'edge_1_2', source: 'node_1', target: 'node_2' }],
    },
    summaryFr: 'Workflow automatisant la conception 3D, le FEM et l\'export STL.',
    warnings: [],
  },
  agentLogs: [
    { step: 'ROUTING', message: 'Routed to workflow agent' },
    { step: 'CODEGEN', message: 'Gemini generation completed' },
    { step: 'VALIDATE', message: 'JSON schema verified' },
  ],
  completedAt: '2027-01-01T16:12:36.934Z',
};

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

describe('contrats Make.com réels', () => {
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

  it('accepte le payload sysml exact avec diagramCode et une arête sans id', async () => {
    const { result } = await generateFromPayload(sysmlPayload, 'sysml', 'test_sysml_lite_005');
    expect(result).toMatchObject({ jobId: 'test_sysml_lite_005', engine: 'openflowkit', status: 'succeeded' });
    expect(result.result).toEqual(sysmlPayload.result);
  });

  it('accepte le payload electronics exact avec components, connections et formulasLatex', async () => {
    const { result } = await generateFromPayload(electronicsPayload, 'electronics', 'test_elec_lite_005');
    expect(result).toMatchObject({ jobId: 'test_elec_lite_005', engine: 'circuit_ir', status: 'succeeded' });
    expect(result.result).toEqual(electronicsPayload.result);
  });

  it('accepte le payload workflow exact avec le graphe React Flow complet', async () => {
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
