import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MakeGenerationResultSchema, type MakeRequest } from '@nexus-cad/unified-kernel';
import { requestMakeGeneration } from '../src/features/engineering/api';
import { MakeResultPanel } from '../src/features/engineering/MakeResultPanel';
import { exactMakePayloads, exactMakeResponses, type ExactMakeDomain } from './make-fixtures';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: ReactNode; to?: string; className?: string }) => <a href={to} className={className}>{children}</a>,
}));

const domains = Object.keys(exactMakeResponses) as ExactMakeDomain[];

afterEach(() => vi.unstubAllGlobals());

function requestFor(domain: ExactMakeDomain): MakeRequest {
  return {
    jobId: exactMakeResponses[domain].jobId,
    domain,
    prompt: 'Générer le résultat demandé',
    parameters: { units: 'mm', material: 'aluminium', constraints: [] },
  };
}

function render(domain: ExactMakeDomain): string {
  return renderToStaticMarkup(<MakeResultPanel response={exactMakeResponses[domain]} />);
}

describe('contrats et rendus Make avec les payloads verbatim', () => {
  it.each(domains)('le client Web valide et accepte la réponse normalisée %s', async (domain) => {
    const expected = exactMakeResponses[domain];
    expect(MakeGenerationResultSchema.parse(expected)).toEqual(expected);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(expected), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestMakeGeneration(requestFor(domain))).resolves.toEqual(expected);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/ai/make/generate');
  });

  it('conserve les IDs, moteurs et structures verbatim des quatre payloads', () => {
    expect(exactMakePayloads.cad3d.jobId).toBe('test_cad_lite_005');
    expect(exactMakePayloads.sysml.jobId).toBe('test_sysml_lite_005');
    expect(exactMakePayloads.electronics.jobId).toBe('test_elec_lite_005');
    expect(exactMakePayloads.workflow.jobId).toBe('test_wf_lite_005');
    expect(exactMakePayloads.cad3d.engine).toBe('jscad');
    expect(exactMakePayloads.sysml.engine).toBe('openflowkit');
    expect(exactMakePayloads.electronics.engine).toBe('circuit_ir');
    expect(exactMakePayloads.workflow.engine).toBe('reactflow_dag');
    expect(exactMakePayloads.workflow.result.graph.nodes).toHaveLength(7);
  });

  it('remonte le chemin exact d’une réponse normalisée invalide', async () => {
    const invalid = {
      ...exactMakeResponses.cad3d,
      result: { ...exactMakeResponses.cad3d.result, summaryFr: 42 },
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(invalid), { status: 200 })));
    await expect(requestMakeGeneration(requestFor('cad3d'))).rejects.toThrow('result.summaryFr');
  });

  it('affiche le source JSCAD verbatim, les métriques, les logs et le viewport CAD', () => {
    const html = render('cad3d');
    expect(html).toContain('const { cuboid, cylinder } = jscad.primitives');
    expect(html).toContain('// Main body');
    expect(html).toContain('const bracket = subtract(base, [hole1, hole2]);');
    expect(html).toContain('Conception paramétrique robuste');
    expect(html).toContain('boundingBoxMm');
    expect(html).toContain('Aluminium 6061-T6');
    expect(html).toContain('ROUTING · Routed to cad3d agent');
    expect(html).toContain('Valider et exécuter OpenJSCAD');
    expect(html).toContain('2027-01-01T16:11:23.455Z');
  });

  it('affiche le diagramCode Mermaid et les trois nœuds SysML verbatim', () => {
    const html = render('sysml');
    expect(html).toContain('classDiagram');
    expect(html).toContain('Rover *-- Batterie : contient');
    expect(html).toContain('Diagramme de définition de bloc');
    expect(html).toContain('Graphe Make React Flow');
    expect(exactMakePayloads.sysml.result.graph.nodes).toHaveLength(3);
  });

  it('affiche components, connections, formulasLatex et warnings electronics verbatim', () => {
    const html = render('electronics');
    expect(html).toContain('LM7805');
    expect(html).toContain('Condensateur de découplage');
    expect(html).toContain('0.33uF');
    expect(html).toContain('VIN');
    expect(html).toContain('U1:IN');
    expect(html).toContain('V_{OUT}');
    expect(html).toContain('dropout voltage');
    expect(html).toContain('Ce circuit représente');
  });

  it('affiche le graphe React Flow workflow verbatim et son lien', () => {
    const html = render('workflow');
    expect(html).toContain('Graphe Make React Flow');
    expect(html).toContain('Ce workflow automatise la conception 3D');
    expect(html).toContain('/workflow');
    expect(html).toContain('2027-01-01T16:12:36.934Z');
    expect(exactMakePayloads.workflow.result.graph.edges[4]?.sourceHandle).toBe('true');
  });
});
